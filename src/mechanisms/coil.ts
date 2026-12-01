import RAPIER from "@dimforge/rapier3d-compat";
/** A named contact-driven actuator; no impulse is applied without a live contact. */
export class ContactCoil {
  private nextTick = 0;
  constructor(
    readonly id: string,
    readonly cooldownTicks: number,
    readonly impulse: number,
  ) {
    if (
      !id ||
      !Number.isSafeInteger(cooldownTicks) ||
      cooldownTicks < 1 ||
      !Number.isFinite(impulse) ||
      impulse <= 0
    )
      throw new RangeError("Invalid coil configuration");
  }
  replayState() {
    return {
      id: this.id,
      cooldownTicks: this.cooldownTicks,
      impulse: this.impulse,
      nextTick: this.nextTick,
    };
  }
  fire(
    tick: number,
    body: RAPIER.RigidBody,
    contact: {
      direction: { x: number; y: number; z: number };
      point: { x: number; y: number; z: number };
    } | null,
  ): boolean {
    if (!Number.isSafeInteger(tick) || tick < 0)
      throw new RangeError("Invalid tick");
    if (!contact || tick < this.nextTick) return false;
    const { x, y, z } = contact.direction;
    const magnitude = Math.hypot(x, y, z);
    if (
      !Number.isFinite(magnitude) ||
      magnitude === 0 ||
      !Object.values(contact.point).every(Number.isFinite)
    )
      throw new RangeError("Invalid coil contact");
    body.applyImpulseAtPoint(
      {
        x: (this.impulse * x) / magnitude,
        y: (this.impulse * y) / magnitude,
        z: (this.impulse * z) / magnitude,
      },
      contact.point,
      true,
    );
    this.nextTick = tick + this.cooldownTicks;
    return true;
  }
}
