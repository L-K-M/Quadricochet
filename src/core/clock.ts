import type { EventOrderKey } from "./events";

/** The authoritative simulation clock. One tick is 1/240 second. */
export const TICKS_PER_SECOND = 240;
export const MATCH_TICKS = 180 * TICKS_PER_SECOND;

export interface TimerExpiry extends EventOrderKey {
  id: string;
}

/** Integer deadlines avoid wall-clock drift and make pause implicit. */
export class TickClock {
  private deadlines = new Map<string, number>();
  private currentTick = 0;

  get tick(): number {
    return this.currentTick;
  }

  /** Detached deadlines in stable ID order for a future replay snapshot. */
  replayState() {
    return {
      tick: this.currentTick,
      deadlines: [...this.deadlines]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([id, deadline]) => ({ id, deadline })),
    };
  }

  startTimer(id: string, durationTicks: number): void {
    if (!Number.isSafeInteger(durationTicks) || durationTicks <= 0) {
      throw new RangeError("Timer duration must be a positive integer");
    }
    if (!Number.isSafeInteger(this.tick + durationTicks))
      throw new RangeError("Timer deadline overflow");
    if (this.deadlines.has(id)) throw new Error(`Timer already exists: ${id}`);
    this.deadlines.set(id, this.tick + durationTicks);
  }

  cancelTimer(id: string): boolean {
    return this.deadlines.delete(id);
  }

  /** Collect due events before physics; callers apply their effects in event order. */
  collectDue(): TimerExpiry[] {
    const due = [...this.deadlines]
      .filter(([, deadline]) => deadline <= this.tick)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return due.map(([id]) => {
      this.deadlines.delete(id);
      return {
        id,
        tick: this.tick,
        microstep: 0,
        hitFraction: 0,
        priority: "timer" as const,
        featureId: id,
        ballId: "",
        sequence: 0,
      };
    });
  }

  advance(): void {
    if (
      [...this.deadlines.values()].some((deadline) => deadline <= this.tick)
    ) {
      throw new Error("Collect timer expiries before advancing");
    }
    if (!Number.isSafeInteger(this.tick + 1))
      throw new RangeError("Clock overflow");
    this.currentTick += 1;
  }
}
