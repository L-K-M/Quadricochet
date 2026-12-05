/** A bounded kinematic flipper pose, sampled at the fixed physics rate. */
export const FLIPPER_STROKE = (55 * Math.PI) / 180;
export const OUTER_HZ = 240;
export const LAB_PHYSICS_HZ = 480;
export const RAISE_TIME_S = 0.045;
export const RETURN_TIME_S = 0.09;
export const PEAK_ANGULAR_SPEED = (1.5 * FLIPPER_STROKE) / RAISE_TIME_S;
export const BALL_RADIUS = 0.0135;
export const MAX_FLIPPER_REACH = 0.0975;

/** Required fixed microsteps for the configured maximum tip speed. */
export function requiredMicrosteps(
  peakAngularSpeed: number,
  reach = MAX_FLIPPER_REACH,
): number {
  if (
    !Number.isFinite(peakAngularSpeed) ||
    peakAngularSpeed < 0 ||
    !Number.isFinite(reach) ||
    reach <= 0
  ) {
    throw new RangeError("Invalid flipper speed or reach");
  }
  return Math.max(
    2,
    Math.ceil((peakAngularSpeed * reach) / (0.5 * BALL_RADIUS * OUTER_HZ)),
  );
}

/** Smoothstep motion reverses continuously from the current angle when input changes. */
export class FlipperMotion {
  private start = 0;
  private target = 0;
  private steps = 0;
  private velocity = 0;

  constructor(private readonly microsteps = 2) {
    if (!Number.isSafeInteger(microsteps) || microsteps < 2)
      throw new RangeError("Invalid microstep count");
  }
  private duration = 1;
  private position = 0;

  get angle(): number {
    return this.position;
  }

  get angularVelocity(): number {
    return this.velocity;
  }

  replayState() {
    return {
      microsteps: this.microsteps,
      start: this.start,
      target: this.target,
      steps: this.steps,
      velocity: this.velocity,
      duration: this.duration,
      position: this.position,
    };
  }

  setPressed(pressed: boolean): void {
    const target = pressed ? FLIPPER_STROKE : 0;
    if (target === this.target) return;
    this.start = this.position;
    this.target = target;
    this.steps = 0;
    // Keep the configured full-stroke velocity bound even on reversal.
    this.duration =
      ((pressed ? RAISE_TIME_S : RETURN_TIME_S) *
        Math.abs(this.target - this.start)) /
      FLIPPER_STROKE;
  }

  step(): number {
    if (this.position === this.target) {
      this.velocity = 0;
      return this.position;
    }
    const previous = this.position;
    const dt = 1 / (OUTER_HZ * this.microsteps);
    this.steps++;
    const t = Math.min(1, (this.steps * dt) / this.duration);
    this.position =
      this.start + (this.target - this.start) * t * t * (3 - 2 * t);
    if (t === 1) this.position = this.target;
    this.velocity = (this.position - previous) / dt;
    return this.position;
  }
}
