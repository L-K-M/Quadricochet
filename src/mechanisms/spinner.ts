import type { PlayerId } from "../core/scoring";
const TURN = Math.PI * 2;
const REVERSAL_NOISE = (5 * Math.PI) / 180;
export interface SpinnerContact {
  ballId: string;
  controller: PlayerId | null;
  impulse: number;
}
/** Contact-driven rotor bookkeeping; callers provide measured unwrapped angular travel. */
export class Spinner {
  private driver: PlayerId | null = null;
  private sourceBall: string | null = null;
  private direction = 0;
  private progress = 0;
  private reversal = 0;
  private idleTicks = 0;
  private toggleArmed = true;
  constructor(private readonly idleSamples = 240) {
    if (!Number.isSafeInteger(idleSamples) || idleSamples < 1)
      throw new RangeError("Invalid spinner idle interval");
  }
  contact(contacts: readonly SpinnerContact[], threshold = 0.001): void {
    const eligible = contacts
      .filter((c) => Number.isFinite(c.impulse) && c.impulse > threshold)
      .slice()
      .sort(
        (a, b) =>
          b.impulse - a.impulse ||
          (a.ballId < b.ballId ? -1 : a.ballId > b.ballId ? 1 : 0),
      );
    if (eligible.length) {
      this.driver = eligible[0].controller;
      this.sourceBall = eligible[0].ballId;
    }
  }
  get sourceBallId(): string | null {
    return this.sourceBall;
  }
  replayState() {
    return {
      idleSamples: this.idleSamples,
      driver: this.driver,
      sourceBall: this.sourceBall,
      direction: this.direction,
      progress: this.progress,
      reversal: this.reversal,
      idleTicks: this.idleTicks,
      toggleArmed: this.toggleArmed,
    };
  }
  step(
    delta: number,
    angularSpeed: number,
  ): { turns: number; driver: PlayerId | null; toggle: boolean } {
    if (!Number.isFinite(delta) || !Number.isFinite(angularSpeed))
      throw new RangeError("Invalid rotor motion");
    const sign = Math.sign(delta);
    if (sign && this.direction && sign !== this.direction) {
      this.reversal += Math.abs(delta);
      if (this.reversal > REVERSAL_NOISE) {
        this.direction = sign;
        this.progress = this.reversal;
        this.reversal = 0;
      }
    } else if (sign) {
      this.direction = sign;
      const forward = Math.max(0, Math.abs(delta) - this.reversal);
      this.reversal = Math.max(0, this.reversal - Math.abs(delta));
      this.progress += forward;
    }
    const turns = Math.floor(this.progress / TURN);
    this.progress -= turns * TURN;
    const toggle = turns > 0 && this.toggleArmed;
    if (toggle) this.toggleArmed = false;
    const driver = this.driver;
    this.idleTicks = Math.abs(angularSpeed) < 0.2 ? this.idleTicks + 1 : 0;
    if (this.idleTicks >= this.idleSamples) {
      this.driver = null;
      this.sourceBall = null;
      this.progress = 0;
      this.reversal = 0;
      this.direction = 0;
      this.toggleArmed = true;
    }
    return { turns, driver, toggle };
  }
}
