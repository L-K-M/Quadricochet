import RAPIER from "@dimforge/rapier3d-compat";

/** Laboratory straight-stroke kinematic plate: balls move only through solver contact. */
export class LinearPusher {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private target = 0;
  private readonly axis: { x: number; z: number };
  constructor(
    world: RAPIER.World,
    private readonly rest: { x: number; y: number; z: number },
    readonly travel: number,
    readonly speed: number,
    axis: { x: number; z: number } = { x: 1, z: 0 },
  ) {
    if (
      ![rest.x, rest.y, rest.z, travel, speed, axis.x, axis.z].every(
        Number.isFinite,
      ) ||
      travel <= 0 ||
      speed <= 0 ||
      Math.hypot(axis.x, axis.z) === 0
    )
      throw new RangeError("Invalid pusher parameters");
    const length = Math.hypot(axis.x, axis.z);
    this.axis = { x: axis.x / length, z: axis.z / length };
    const angle = -Math.atan2(this.axis.z, this.axis.x);
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(rest.x, rest.y, rest.z)
        .setRotation({
          x: 0,
          y: Math.sin(angle / 2),
          z: 0,
          w: Math.cos(angle / 2),
        }),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.004, 0.02, 0.035),
      this.body,
    );
  }
  get position(): number {
    const p = this.body.translation();
    return Math.max(
      0,
      Math.min(
        this.travel,
        (p.x - this.rest.x) * this.axis.x + (p.z - this.rest.z) * this.axis.z,
      ),
    );
  }
  requestExtended(extended: boolean): void {
    this.target = extended ? this.travel : 0;
  }
  /** The caller must check the full swept envelope before allowing motion. */
  step(dt: number, blocked: boolean): void {
    if (!Number.isFinite(dt) || dt <= 0)
      throw new RangeError("Invalid timestep");
    const current = this.position,
      distance = this.speed * dt;
    const next = blocked
      ? current
      : this.target > current
        ? Math.min(this.target, current + distance)
        : Math.max(this.target, current - distance);
    this.body.setNextKinematicTranslation({
      x: this.rest.x + this.axis.x * next,
      y: this.rest.y,
      z: this.rest.z + this.axis.z * next,
    });
  }
}
