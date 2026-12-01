import { TICKS_PER_SECOND } from "./clock";

export interface WatchdogEvents {
  retry: boolean;
  search: boolean;
  recovery: boolean;
}

/** Progress timer for an active physical operation; call only on simulation ticks. */
export class MechanismWatchdog {
  private progressTick: number | null = null;
  private lastTick = -1;
  private lastRetry = -Infinity;
  private searched = false;
  private recovered = false;
  replayState() {
    return {
      progressTick: this.progressTick,
      lastTick: this.lastTick,
      lastRetry: this.lastRetry,
      searched: this.searched,
      recovered: this.recovered,
    };
  }
  begin(tick: number): void {
    if (!Number.isSafeInteger(tick) || tick < 0)
      throw new RangeError("Invalid tick");
    if (this.progressTick !== null)
      throw new Error("Operation already watched");
    this.progressTick = tick;
    this.lastTick = tick;
    this.lastRetry = tick;
    this.searched = false;
    this.recovered = false;
  }
  end(): void {
    this.progressTick = null;
  }
  advance(tick: number, progressed = false): WatchdogEvents {
    if (this.progressTick === null) throw new Error("No active operation");
    if (!Number.isSafeInteger(tick) || tick < this.lastTick)
      throw new RangeError("Tick moved backwards");
    this.lastTick = tick;
    if (this.recovered) return { retry: false, search: false, recovery: false };
    if (progressed) {
      this.progressTick = tick;
      this.lastRetry = tick;
      this.searched = false;
    }
    const elapsed = tick - this.progressTick;
    const retry =
      !this.recovered &&
      elapsed >= TICKS_PER_SECOND &&
      tick - this.lastRetry >= TICKS_PER_SECOND;
    if (retry) this.lastRetry = tick;
    const search = !this.searched && elapsed >= 5 * TICKS_PER_SECOND;
    if (search) this.searched = true;
    const recovery = !this.recovered && elapsed >= 15 * TICKS_PER_SECOND;
    if (recovery) this.recovered = true;
    return { retry: retry && !recovery, search, recovery };
  }
}
