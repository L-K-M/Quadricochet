/** Confirms a supported held-flipper cradle after 500 ms and less than 5 mm travel. */
export class CradleWatch {
  private anchor: { x: number; y: number; z: number } | null = null;
  private feature: string | null = null;
  private ticks = 0;
  replayState() {
    return {
      anchor: this.anchor ? { ...this.anchor } : null,
      feature: this.feature,
      ticks: this.ticks,
    };
  }
  sample(
    position: { x: number; y: number; z: number },
    speed: number,
    supportingFlipper: string | null,
  ): boolean {
    if (!supportingFlipper || !Number.isFinite(speed) || speed >= 0.1) {
      this.reset();
      return false;
    }
    if (
      this.feature !== supportingFlipper ||
      !this.anchor ||
      Math.hypot(
        position.x - this.anchor.x,
        position.y - this.anchor.y,
        position.z - this.anchor.z,
      ) >= 0.005
    ) {
      this.feature = supportingFlipper;
      this.anchor = { ...position };
      this.ticks = 1;
      return false;
    }
    this.ticks++;
    return this.ticks >= 120;
  }
  reset(): void {
    this.anchor = null;
    this.feature = null;
    this.ticks = 0;
  }
}
