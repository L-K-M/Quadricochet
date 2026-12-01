import { TICKS_PER_SECOND } from "./clock";

const TICK_MS = 1000 / TICKS_PER_SECOND;
const MAX_TICKS_PER_FRAME = 12;
const MAX_DEBT_MS = 250;

/** Wall time only schedules fixed ticks; pauses never advance simulation. */
export class FixedAccumulator {
  private previous: number | null = null;
  private paused = false;
  private debt = 0;
  private totalTicks = 0;
  private samples: { time: number; ticks: number }[] = [];

  reset(): void {
    this.previous = null;
    this.paused = false;
    this.debt = 0;
    this.totalTicks = 0;
    this.samples = [];
  }

  frame(
    now: number,
    tick: () => unknown,
  ): { ticks: number; alpha: number; performancePause: boolean } {
    if (this.paused) return { ticks: 0, alpha: 0, performancePause: true };
    if (!Number.isFinite(now)) throw new RangeError("Invalid frame time");
    if (this.previous === null) {
      this.previous = now;
      this.samples.push({ time: now, ticks: 0 });
      return { ticks: 0, alpha: 0, performancePause: false };
    }
    const elapsed = now - this.previous;
    this.previous = now;
    if (
      elapsed < 0 ||
      elapsed > MAX_DEBT_MS ||
      this.debt + elapsed > MAX_DEBT_MS
    ) {
      this.reset();
      this.paused = true;
      return { ticks: 0, alpha: 0, performancePause: true };
    }
    this.debt += elapsed;
    let ticks = 0;
    while (this.debt + 1e-9 >= TICK_MS && ticks < MAX_TICKS_PER_FRAME) {
      const outcome = tick();
      // A fault may pause in the middle of an attempted tick, before physics.
      // Do not spend simulation debt or invoke the callback again in that frame.
      if (outcome === "incomplete") break;
      this.debt -= TICK_MS;
      ticks++;
      // A completed tick can itself enter Results or pause for recovery.
      if (outcome === "stop") break;
    }
    this.totalTicks += ticks;
    this.samples.push({ time: now, ticks: this.totalTicks });
    while (this.samples.length > 2 && this.samples[1].time <= now - 2000)
      this.samples.shift();
    const oldest = this.samples[0];
    if (
      now - oldest.time >= 2000 &&
      (this.totalTicks - oldest.ticks) * TICK_MS < (now - oldest.time) * 0.9
    ) {
      this.reset();
      this.paused = true;
      return { ticks, alpha: 0, performancePause: true };
    }
    return {
      ticks,
      alpha: Math.min(1, Math.max(0, this.debt / TICK_MS)),
      performancePause: false,
    };
  }
}
