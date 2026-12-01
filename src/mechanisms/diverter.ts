import { TICKS_PER_SECOND } from "../core/clock";
export type OrdinaryRoute = "return" | "crossfire";
/** Gate motor logic; caller must supply the physical swept-envelope occupancy. */
export class Diverter {
  private actualValue: OrdinaryRoute = "return";
  private requestedValue: OrdinaryRoute = "return";
  private movingTo: OrdinaryRoute | null = null;
  private remaining = 0;
  private lastTick: number | null = null;
  get actual(): OrdinaryRoute {
    return this.actualValue;
  }
  get requested(): OrdinaryRoute {
    return this.requestedValue;
  }
  get moving(): boolean {
    return this.movingTo !== null;
  }
  replayState() {
    return {
      actual: this.actualValue,
      requested: this.requestedValue,
      movingTo: this.movingTo,
      remaining: this.remaining,
      lastTick: this.lastTick,
    };
  }
  toggle(): void {
    this.requestedValue =
      this.requestedValue === "return" ? "crossfire" : "return";
  }
  step(tick: number, occupied: boolean): void {
    if (!Number.isSafeInteger(tick) || tick < 0)
      throw new RangeError("Invalid tick");
    if (this.lastTick !== null && tick < this.lastTick)
      throw new RangeError("Tick moved backwards");
    const elapsed = this.lastTick === null ? 0 : tick - this.lastTick;
    this.lastTick = tick;
    if (this.movingTo && !occupied) {
      this.remaining -= elapsed;
      if (this.remaining <= 0) {
        this.actualValue = this.movingTo;
        this.movingTo = null;
      }
    }
    if (
      !this.movingTo &&
      !occupied &&
      this.actualValue !== this.requestedValue
    ) {
      this.movingTo = this.requestedValue;
      this.remaining = Math.ceil(0.1 * TICKS_PER_SECOND);
    }
  }
}
