import { TICKS_PER_SECOND } from "./clock";
interface Sample {
  distance: number;
  disqualifies: boolean;
}
/** Sliding no-progress window for live balls, measured in simulation ticks. */
export class BallSearchWatch {
  private readonly window = 5 * TICKS_PER_SECOND;
  private readonly samples: Sample[] = [];
  private previous: { x: number; y: number; z: number } | null = null;
  private next = 0;
  private distance = 0;
  private disqualified = 0;
  replayState() {
    return {
      window: this.window,
      samples: this.samples.map((sample) => ({ ...sample })),
      previous: this.previous ? { ...this.previous } : null,
      next: this.next,
      distance: this.distance,
      disqualified: this.disqualified,
    };
  }
  reset(): void {
    this.samples.length = 0;
    this.previous = null;
    this.next = 0;
    this.distance = 0;
    this.disqualified = 0;
  }
  sample(
    position: { x: number; y: number; z: number },
    speed: number,
    mechanismProgress: boolean,
    exempt: boolean,
  ): boolean {
    if (
      ![position.x, position.y, position.z, speed].every(Number.isFinite) ||
      speed < 0
    )
      throw new RangeError("Invalid ball telemetry");
    if (exempt) {
      this.reset();
      return false;
    }
    const distance = this.previous
      ? Math.hypot(
          position.x - this.previous.x,
          position.y - this.previous.y,
          position.z - this.previous.z,
        )
      : 0;
    this.previous = { ...position };
    const sample = {
      distance,
      disqualifies: speed >= 0.03 || mechanismProgress,
    };
    if (this.samples.length === this.window) {
      const old = this.samples[this.next];
      this.distance -= old.distance;
      this.disqualified -= Number(old.disqualifies);
    }
    this.samples[this.next] = sample;
    this.next = (this.next + 1) % this.window;
    this.distance += sample.distance;
    this.disqualified += Number(sample.disqualifies);
    return (
      this.samples.length === this.window &&
      this.disqualified === 0 &&
      this.distance < 0.02
    );
  }
}
