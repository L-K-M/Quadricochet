import { CanonicalStateWriter } from "../input/canonical-state";
import { encodeDiagnostic } from "../input/diagnostic-encoding";
import { sha256 } from "../input/sha256";
import { ReplayV2Recorder } from "../input/replay-v2-recorder";
import type { ReplayIdentity } from "../input/replay";
import type { InputCommand } from "../input/commands";
import type { ReplayV2 } from "../input/replay-v2";
import type { ReplayV2Target } from "../input/replay-v2-driver";
import { GameSimulation } from "./game";
import type { MatchPhase } from "../core/match";

/** Debugging hash: not the release state schema or a cross-runtime claim. */
export function diagnosticReplayHash(game: GameSimulation): string {
  return sha256(
    new CanonicalStateWriter()
      .blob(encodeDiagnostic(game.diagnosticState()))
      .blob(game.world.takeSnapshot())
      .bytes(),
  );
}

/** Records the same commands and lifecycle operations applied to this game. */
export class DiagnosticReplaySession {
  private recorder: ReplayV2Recorder | null = null;
  private advancing = false;
  private expectedTick: number;
  private expectedPhase: MatchPhase;
  private timelinePaused = false;
  private stopped = false;
  private resultValue: ReplayV2 | null = null;
  private errorValue: string | null = null;
  constructor(
    private readonly game: GameSimulation,
    readonly identity: ReplayIdentity,
  ) {
    this.expectedTick = game.rules.match.tick;
    this.expectedPhase = game.rules.match.phase;
    try {
      if (game.rules.match.phase !== "ready")
        throw new Error("Recording requires a ready game");
      if (identity.microsteps !== game.microsteps)
        throw new Error("Recording microstep identity mismatch");
      this.recorder = new ReplayV2Recorder({
        format: 2,
        purpose: "diagnostic",
        initialPhase: "ready",
        practiceSeat: game.practiceSeat,
        ...(game.experimentalService
          ? { experimentalService: true as const }
          : {}),
        ...(game.experimentalOverflow
          ? { experimentalOverflow: true as const }
          : {}),
        ...(game.experimentalFeederCurb
          ? { experimentalFeederCurb: true as const }
          : {}),
        ...(game.experimentalOutlane
          ? { experimentalOutlane: true as const }
          : {}),
        appVersion: identity.appVersion,
        build: identity.build,
        engine: identity.engine,
        tableHash: identity.tableHash,
        rulesHash: identity.rulesHash,
        assetHash: identity.assetHash,
        inputVersion: identity.inputVersion,
        prngVersion: identity.prngVersion,
        microsteps: identity.microsteps,
        seed: game.seed,
        mode: game.practiceSeat ? "practice" : "competitive",
        baseCount: game.baseCount,
        tickRate: 240,
        seats: [1, 2, 3, 4],
        rotation: game.rotation,
        initialHash: diagnosticReplayHash(game),
      });
    } catch (error) {
      this.fail(error);
    }
  }
  get replay(): ReplayV2 | null {
    return this.resultValue ? structuredClone(this.resultValue) : null;
  }
  get error(): string | null {
    return this.errorValue;
  }
  start(): void {
    this.assertIdle();
    this.checkSynchronized();
    this.game.start();
    this.rememberBoundary();
    this.record((recorder) =>
      recorder.append({ type: "start", tick: this.game.rules.match.tick }),
    );
  }
  /** Apply a complete batch and its tick atomically relative to UI lifecycle callbacks. */
  advance(commands: readonly InputCommand[] = []): boolean {
    this.assertIdle();
    this.checkSynchronized();
    if (this.game.rules.match.phase !== "running")
      throw new Error("Game is not running");
    this.advancing = true;
    try {
      const tick = this.game.rules.match.tick;
      const snapshot = commands.map((command) => ({
        tick: command.tick,
        sequence: command.sequence,
        player: command.player,
        action: command.action,
        pressed: command.pressed,
      }));
      if (
        snapshot.some(
          (c) =>
            c.tick !== tick ||
            !Number.isSafeInteger(c.sequence) ||
            c.sequence < 0 ||
            ![1, 2, 3, 4].includes(c.player) ||
            !["left", "right", "launch"].includes(c.action) ||
            typeof c.pressed !== "boolean",
        )
      )
        throw new Error("Invalid live command batch");
      for (const command of snapshot) {
        this.record((recorder) =>
          recorder.append({ type: "command", ...command }),
        );
        this.game.setAction(command.player, command.action, command.pressed);
      }
      const completed = this.game.step();
      this.rememberBoundary();
      this.record((recorder) =>
        recorder.append({
          type: "attempt",
          tick,
          outcome: completed ? "completed" : "interrupted",
        }),
      );
      const phase = this.game.rules.match.phase as MatchPhase;
      if (phase === "paused") this.recordPause();
      else if (phase === "results") this.finish();
      return completed;
    } catch (error) {
      // A failed step may already have changed physics or scoring without
      // advancing the clock. Never publish or resume recording that prefix.
      this.fail(error);
      throw error;
    } finally {
      this.advancing = false;
    }
  }
  step(): boolean {
    return this.advance();
  }
  pause(): void {
    this.assertIdle();
    this.checkSynchronized();
    this.game.pause();
    this.rememberBoundary();
    if (this.game.rules.match.phase === "paused") this.recordPause();
  }
  reconnect(): void {
    this.assertIdle();
    this.checkSynchronized();
    if (this.timelinePaused)
      this.record((recorder) =>
        recorder.append({
          type: "reconnect",
          tick: this.game.rules.match.tick,
        }),
      );
  }
  resume(): void {
    this.assertIdle();
    this.checkSynchronized();
    this.game.resume();
    this.rememberBoundary();
    if (this.game.rules.match.phase === "paused") return;
    if (this.timelinePaused) {
      this.record((recorder) =>
        recorder.append({
          type: "resume",
          tick: this.game.rules.match.tick,
        }),
      );
      this.timelinePaused = false;
    }
    if (this.game.rules.match.phase === "results") this.finish();
  }
  /** End the active session; a completed final tick still produces Results. */
  end(): ReturnType<GameSimulation["abandon"]> {
    this.assertIdle();
    this.checkSynchronized();
    const abandoned = this.game.abandon();
    this.rememberBoundary();
    if (this.game.rules.match.phase === "results") {
      if (this.timelinePaused) {
        this.record((recorder) =>
          recorder.append({
            type: "resume",
            tick: this.game.rules.match.tick,
          }),
        );
        this.timelinePaused = false;
      }
    } else {
      this.record((recorder) =>
        recorder.append({
          type: "end",
          tick: this.game.rules.match.tick,
          outcome: this.game.practiceSeat ? "practice-exit" : "abandoned",
        }),
      );
    }
    this.finish();
    return abandoned;
  }
  private recordPause(): void {
    if (this.timelinePaused) return;
    this.record((recorder) =>
      recorder.append({ type: "pause", tick: this.game.rules.match.tick }),
    );
    this.timelinePaused = true;
  }
  private finish(): void {
    if (this.stopped) return;
    this.record((recorder) => {
      this.resultValue = recorder.finish(
        this.game.rules.match.tick,
        diagnosticReplayHash(this.game),
      );
    });
    this.stopped = true;
    this.recorder = null;
  }
  private assertIdle(): void {
    if (this.advancing) throw new Error("Replay session is not reentrant");
  }
  private checkSynchronized(): void {
    if (
      !this.stopped &&
      (this.game.rules.match.tick !== this.expectedTick ||
        this.game.rules.match.phase !== this.expectedPhase)
    )
      this.fail(new Error("Game lifecycle changed outside the recorder"));
  }
  private rememberBoundary(): void {
    this.expectedTick = this.game.rules.match.tick;
    this.expectedPhase = this.game.rules.match.phase;
  }
  private fail(error: unknown): void {
    this.errorValue = error instanceof Error ? error.message : String(error);
    this.stopped = true;
    this.recorder = null;
  }
  private record(operation: (recorder: ReplayV2Recorder) => void): void {
    if (this.stopped || !this.recorder) return;
    try {
      operation(this.recorder);
    } catch (error) {
      this.fail(error);
    }
  }
}

/** Adapter for tests and diagnostic tools; caller owns and disposes the game. */
export function diagnosticReplayTarget(game: GameSimulation): ReplayV2Target {
  return {
    get tick() {
      return game.rules.match.tick;
    },
    phase: () => game.rules.match.phase,
    stateHash: () => diagnosticReplayHash(game),
    start: () => {
      game.start();
      return undefined;
    },
    applyCommand: (command) => {
      game.setAction(command.player, command.action, command.pressed);
      return undefined;
    },
    marker: (kind) => {
      if (kind === "pause") game.pause();
      else if (kind === "resume") game.resume();
      return undefined;
    },
    step: () => game.step(),
    end: (outcome) => {
      if (outcome === "abandoned") game.abandon();
      return undefined;
    },
  };
}
