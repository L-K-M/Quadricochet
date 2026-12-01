import { parseReplayV2, type ReplayHeaderV2, type ReplayV2 } from "./replay-v2";
import type { ReplayTarget } from "./replay-driver";
import type { MatchPhase } from "../core/match";
import { MATCH_TICKS } from "../core/clock";

export interface ReplayV2Target extends ReplayTarget {
  end?(outcome: "abandoned" | "practice-exit"): undefined;
  start?(): undefined;
  phase?(): MatchPhase;
}

/** Advance a validated v2 stream through one completed simulation tick at a time. */
export class ReplayV2Driver {
  private readonly replay: ReplayV2;
  private index = 0;
  private expectedTick = 0;
  private finished = false;
  private failed = false;
  private advancing = false;
  private readonly target: ReplayV2Target;
  constructor(
    json: string,
    expected: Parameters<typeof parseReplayV2>[1],
    targetOrFactory:
      ReplayV2Target | ((header: Readonly<ReplayHeaderV2>) => ReplayV2Target),
  ) {
    this.replay = parseReplayV2(json, expected);
    const target =
      typeof targetOrFactory === "function"
        ? targetOrFactory(structuredClone(this.replay.header))
        : targetOrFactory;
    this.target = target;
    if (
      this.replay.events.some((event) => event.type === "start") &&
      !target.start
    )
      throw new Error("Replay target does not support start");
    if (this.replay.events.some((event) => event.type === "end") && !target.end)
      throw new Error("Replay target does not support session end");
    if (this.replay.header.purpose === "session" && !target.phase)
      throw new Error("Replay target does not expose session phase");
    if (target.tick !== 0)
      throw new Error("Replay target must start at tick 0");
    if (this.stateHash(0) !== this.replay.header.initialHash)
      throw new Error("Replay initial state hash mismatch");
    if (
      this.target.phase &&
      this.phaseAt(0) !== this.replay.header.initialPhase
    )
      throw new Error("Replay initial phase mismatch");
    if (this.replay.header.finalTick === 0) this.finish();
  }
  get done(): boolean {
    return this.finished && !this.failed;
  }
  advance(): boolean {
    if (this.failed) throw new Error("Replay driver has failed");
    if (this.finished) return false;
    if (this.advancing) {
      this.failed = true;
      throw new Error("Replay playback is not reentrant");
    }
    this.advancing = true;
    try {
      const tick = this.expectedTick;
      if (this.target.tick !== tick)
        throw new Error("Replay target tick changed outside playback");
      while (true) {
        const event = this.replay.events[this.index++];
        if (!event || event.tick !== tick)
          throw new Error("Invalid replay timeline");
        if (event.type === "checkpoint") {
          if (this.stateHash(tick) !== event.hash)
            throw new Error(`Replay checkpoint mismatch at tick ${tick}`);
        } else if (event.type === "start") {
          this.dispatchStart(tick);
        } else if (event.type === "command") {
          const command = {
            tick: event.tick,
            sequence: event.sequence,
            player: event.player,
            action: event.action,
            pressed: event.pressed,
          };
          this.dispatch(() => this.target.applyCommand(command), tick);
        } else if (event.type === "attempt") {
          const result: unknown = this.target.step();
          if (typeof result !== "boolean") {
            this.discardAsync(result);
            throw new Error("Replay target step must be synchronous");
          }
          const completed = event.outcome === "completed";
          if (
            result !== completed ||
            this.target.tick !== tick + (completed ? 1 : 0) ||
            (!completed &&
              this.target.phase &&
              this.phaseAt(tick) !== "paused") ||
            this.failed
          )
            throw new Error(`Replay attempt mismatch at tick ${tick}`);
          if (completed) {
            this.expectedTick++;
            if (this.expectedTick === this.replay.header.finalTick)
              this.finish();
            return true;
          }
        } else if (event.type !== "end") this.dispatchMarker(event.type, tick);
        else throw new Error("Unexpected replay end");
      }
    } catch (error) {
      this.failed = true;
      throw error;
    } finally {
      this.advancing = false;
    }
  }
  private finish(): void {
    const tick = this.expectedTick;
    if (
      this.target.phase &&
      this.replay.header.mode === "competitive" &&
      tick === MATCH_TICKS
    ) {
      const hasPause = this.replay.events
        .slice(this.index)
        .some((event) => event.type === "pause");
      if (this.phaseAt(tick) !== (hasPause ? "paused" : "results"))
        throw new Error("Replay terminal pause mismatch");
    }
    while (this.index < this.replay.events.length) {
      const event = this.replay.events[this.index];
      if (event.tick !== tick) throw new Error("Invalid terminal replay event");
      if (event.type === "checkpoint") {
        if (this.stateHash(tick) !== event.hash)
          throw new Error(`Replay checkpoint mismatch at tick ${tick}`);
      } else if (event.type === "start") {
        this.dispatchStart(tick);
      } else if (
        event.type === "pause" ||
        event.type === "reconnect" ||
        event.type === "resume"
      ) {
        this.dispatchMarker(event.type, tick);
      } else if (event.type === "command") {
        const command = {
          tick: event.tick,
          sequence: event.sequence,
          player: event.player,
          action: event.action,
          pressed: event.pressed,
        };
        this.dispatch(() => this.target.applyCommand(command), tick);
      } else if (event.type === "attempt" && event.outcome === "interrupted") {
        const result: unknown = this.target.step();
        if (typeof result !== "boolean") {
          this.discardAsync(result);
          throw new Error("Replay target step must be synchronous");
        }
        if (
          result ||
          this.target.tick !== tick ||
          this.failed ||
          (this.target.phase && this.phaseAt(tick) !== "paused")
        )
          throw new Error(`Replay attempt mismatch at tick ${tick}`);
      } else if (event.type === "end") {
        if (!this.target.end)
          throw new Error("Replay target does not support session end");
        this.dispatch(() => this.target.end!(event.outcome), tick);
      } else throw new Error("Invalid terminal replay event");
      this.index++;
    }
    if (this.stateHash(tick) !== this.replay.header.finalHash)
      throw new Error("Replay final state hash mismatch");
    if (this.target.phase && this.replay.header.mode === "competitive") {
      const last = this.replay.events.at(-1);
      const expected =
        this.replay.header.finalTick === MATCH_TICKS
          ? "results"
          : last?.type === "end" && last.outcome === "abandoned"
            ? "abandoned"
            : null;
      if (expected && this.phaseAt(tick) !== expected)
        throw new Error("Replay final phase mismatch");
    }
    this.finished = true;
  }
  private dispatch(call: () => unknown, tick: number): void {
    const result = call();
    if (result !== undefined) {
      this.discardAsync(result);
      throw new Error(
        "Replay callbacks must be synchronous and return undefined",
      );
    }
    if (this.failed || this.target.tick !== tick)
      throw new Error(`Replay callback changed tick ${tick}`);
  }
  private dispatchStart(tick: number): void {
    this.dispatch(() => this.target.start!(), tick);
    if (this.target.phase && this.phaseAt(tick) !== "running")
      throw new Error("Replay start did not enter running phase");
  }
  private dispatchMarker(
    kind: "pause" | "reconnect" | "resume",
    tick: number,
  ): void {
    this.dispatch(() => this.target.marker(kind), tick);
    if (this.target.phase) {
      const expected =
        kind === "resume"
          ? this.replay.header.mode === "competitive" && tick === MATCH_TICKS
            ? "results"
            : "running"
          : "paused";
      if (this.phaseAt(tick) !== expected)
        throw new Error(`Replay ${kind} phase mismatch`);
    }
  }
  private stateHash(tick: number): string {
    const value: unknown = this.target.stateHash();
    if (typeof value !== "string") {
      this.discardAsync(value);
      throw new Error("Replay state hash must be synchronous");
    }
    if (this.failed || this.target.tick !== tick)
      throw new Error(`Replay hash callback changed tick ${tick}`);
    return value;
  }
  private phaseAt(tick: number): MatchPhase {
    if (!this.target.phase)
      throw new Error("Replay target does not expose session phase");
    const phase: unknown = this.target.phase();
    if (typeof phase !== "string") this.discardAsync(phase);
    if (
      !["ready", "running", "paused", "results", "abandoned"].includes(
        phase as string,
      ) ||
      this.failed ||
      this.target.tick !== tick
    )
      throw new Error("Invalid replay target phase");
    return phase as MatchPhase;
  }
  private discardAsync(value: unknown): void {
    void Promise.resolve(value).catch(() => {});
  }
}
