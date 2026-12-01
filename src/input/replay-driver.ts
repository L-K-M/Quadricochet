import type { InputCommand } from "./commands";
import { parseReplay, type Replay } from "./replay";

export interface ReplayTarget {
  /** Number of completed simulation ticks. */
  readonly tick: number;
  stateHash(): string;
  applyCommand(command: InputCommand): undefined;
  marker(kind: Replay["markers"][number]["kind"]): undefined;
  /** Advance one simulation tick; no render or wall-clock work belongs here. */
  step(): boolean;
}

/**
 * Deterministic tick driver. The supplied target owns simulation creation and
 * complete state hashing; live device input must be disabled by the caller.
 */
export class ReplayDriver {
  private readonly replay: Replay;
  private commandIndex = 0;
  private markerIndex = 0;
  private checkpointIndex = 0;
  private expectedTick = 0;
  private finished = false;
  private failed = false;
  private advancing = false;

  constructor(
    json: string,
    expected: Parameters<typeof parseReplay>[1],
    private readonly target: ReplayTarget,
  ) {
    this.replay = parseReplay(json, expected);
    if (target.tick !== 0)
      throw new Error("Replay target must start at tick 0");
    if (this.hashAt(0) !== this.replay.header.initialHash)
      throw new Error("Replay initial state hash mismatch");
    if (this.replay.header.finalTick === 0) {
      this.checkpoint(0);
      if (this.hashAt(0) !== this.replay.header.finalHash)
        throw new Error("Replay final state hash mismatch");
      this.finished = true;
    }
  }

  get done(): boolean {
    return this.finished && !this.failed;
  }

  /** Advance one recorded tick; returns false only after completion. */
  advance(): boolean {
    if (this.failed) throw new Error("Replay driver has failed");
    if (this.finished) return false;
    if (this.advancing) {
      this.failed = true;
      throw new Error("Replay playback is not reentrant");
    }
    this.advancing = true;
    try {
      const tick = this.target.tick;
      if (tick !== this.expectedTick || tick >= this.replay.header.finalTick)
        throw new Error("Replay target tick changed outside playback");
      this.checkpoint(tick);
      while (this.replay.markers[this.markerIndex]?.tick === tick) {
        const kind = this.replay.markers[this.markerIndex++].kind;
        this.dispatch(() => this.target.marker(kind), tick);
      }
      while (this.replay.commands[this.commandIndex]?.tick === tick) {
        const command = { ...this.replay.commands[this.commandIndex++] };
        this.dispatch(() => this.target.applyCommand(command), tick);
      }
      const advanced: unknown = this.target.step();
      if (typeof advanced !== "boolean") {
        this.discardAsync(advanced);
        throw new Error("Replay target step must be synchronous");
      }
      if (!advanced || this.target.tick !== tick + 1 || this.failed)
        throw new Error(`Replay target failed to advance tick ${tick}`);
      this.expectedTick++;
      if (this.target.tick === this.replay.header.finalTick) {
        this.checkpoint(this.target.tick);
        if (this.hashAt(this.target.tick) !== this.replay.header.finalHash)
          throw new Error("Replay final state hash mismatch");
        this.finished = true;
      }
      return true;
    } catch (error) {
      // The target may already have consumed a command or moved physically.
      // Retrying from this partially applied state would duplicate input.
      this.failed = true;
      throw error;
    } finally {
      this.advancing = false;
    }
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

  private discardAsync(value: unknown): void {
    void Promise.resolve(value).catch(() => {});
  }

  private checkpoint(tick: number): void {
    const checkpoint = this.replay.checkpoints[this.checkpointIndex];
    if (checkpoint?.tick !== tick) return;
    if (this.hashAt(tick) !== checkpoint.hash)
      throw new Error(`Replay checkpoint mismatch at tick ${tick}`);
    this.checkpointIndex++;
  }

  private hashAt(tick: number): string {
    const hash: unknown = this.target.stateHash();
    if (typeof hash !== "string") {
      this.discardAsync(hash);
      throw new Error("Replay state hash must be synchronous");
    }
    if (this.failed || this.target.tick !== tick)
      throw new Error(`Replay hash callback changed tick ${tick}`);
    return hash;
  }
}
