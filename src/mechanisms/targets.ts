import { TICKS_PER_SECOND } from "../core/clock";
export type TargetState = "up" | "dropping" | "down" | "resetting";
/** Shared bank state; caller drives physical target poses and reports motion completion. */
export class TargetBank {
  private readonly states: TargetState[] = ["up", "up", "up"];
  private resetDeadline: number | null = null;
  private awarded = false;
  replayState() {
    return {
      states: [...this.states],
      resetDeadline: this.resetDeadline,
      awarded: this.awarded,
    };
  }
  state(index: number): TargetState {
    this.checkIndex(index);
    return this.states[index];
  }
  knock(index: number, tick: number): { accepted: boolean; bank: boolean } {
    this.checkIndex(index);
    if (this.states[index] !== "up") return { accepted: false, bank: false };
    this.states[index] = "dropping";
    const bank = !this.awarded && this.states.every((state) => state !== "up");
    if (bank) {
      this.awarded = true;
      this.resetDeadline = tick + Math.round(0.75 * TICKS_PER_SECOND);
    }
    return { accepted: true, bank };
  }
  finishDrop(index: number): void {
    this.checkIndex(index);
    if (this.states[index] !== "dropping")
      throw new Error("Target is not dropping");
    this.states[index] = "down";
  }
  beginReset(tick: number, clear: boolean): boolean {
    if (
      this.resetDeadline === null ||
      tick < this.resetDeadline ||
      !clear ||
      !this.states.every((state) => state === "down")
    )
      return false;
    (this.states as TargetState[]).fill("resetting");
    this.resetDeadline = null;
    return true;
  }
  finishReset(): void {
    if (!this.states.every((state) => state === "resetting"))
      throw new Error("Reset not in progress");
    for (let index = 0; index < this.states.length; index++)
      (this.states as TargetState[])[index] = "up";
    this.awarded = false;
  }
  private checkIndex(index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= 3)
      throw new RangeError("Invalid target");
  }
}
