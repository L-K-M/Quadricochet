import RAPIER from "@dimforge/rapier3d-compat";
import type { BallSweep } from "./meter-gate";
import { PlanarFrame } from "./planar-frame";

/** A lab stop that swings above its floor; an upstream stop must hold traffic while it moves. */
export class SwingGate {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private requested = false;
  constructor(
    world: RAPIER.World,
    private readonly hinge: { x: number; y: number; z: number },
    readonly width = 0.06,
    readonly duration = 0.1,
    private readonly frame = new PlanarFrame(),
    private readonly side: -1 | 1 = 1,
    readonly halfThickness = 0.005,
  ) {
    if (
      ![hinge.x, hinge.y, hinge.z, width, duration, halfThickness].every(
        Number.isFinite,
      ) ||
      width <= 0 ||
      duration <= 0 ||
      halfThickness <= 0 ||
      (side !== -1 && side !== 1)
    )
      throw new RangeError("Invalid swing gate geometry");
    const start = this.frame.toWorld({
      x: hinge.x,
      y: hinge.y,
      z: hinge.z + (side * width) / 2,
    });
    const rotation = this.frame.rotationToWorld({ x: 0, y: 0, z: 0, w: 1 });
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(start.x, start.y, start.z)
        .setRotation(rotation),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfThickness, 0.025, width / 2),
      this.body,
    );
  }
  get openness(): number {
    const q = this.frame.rotationToLocal(this.body.rotation());
    const yaw = Math.atan2(
      2 * (q.w * q.y + q.x * q.z),
      1 - 2 * (q.y * q.y + q.z * q.z),
    );
    return Math.max(0, Math.min(1, yaw / ((this.side * Math.PI) / 2)));
  }
  requestOpen(open: boolean): void {
    this.requested = open;
  }
  /** Protect the complete gate stroke, including predicted center sweeps. */
  step(dt: number, balls: readonly BallSweep[]): boolean {
    // A rejected replacement command must not leave a previous uncommitted
    // kinematic target armed for the next physics step.
    this.body.setNextKinematicTranslation(this.body.translation());
    this.body.setNextKinematicRotation(this.body.rotation());
    if (!Number.isFinite(dt) || dt <= 0)
      throw new RangeError("Invalid timestep");
    for (const { from, to, radius } of balls)
      if (
        ![from.x, from.y, from.z, to.x, to.y, to.z, radius].every(
          Number.isFinite,
        ) ||
        radius <= 0
      )
        throw new RangeError("Invalid ball sweep");
    const current = this.openness,
      goal = this.requested ? 1 : 0;
    const moving = Math.abs(current - goal) > 1e-7;
    const occupied = balls.some(({ from: worldFrom, to: worldTo, radius }) => {
      const from = this.frame.toLocal(worldFrom),
        to = this.frame.toLocal(worldTo);
      // Restrict the segment to the gate's vertical slab, then conservatively
      // bound the complete leaf stroke by a circle around the hinge. This
      // includes leaf thickness and avoids blocking balls outside its reach.
      let first = 0,
        last = 1;
      const dy = to.y - from.y;
      const low = this.hinge.y - 0.025 - radius,
        high = this.hinge.y + 0.025 + radius;
      if (dy === 0) {
        if (from.y < low || from.y > high) return false;
      } else {
        const a = (low - from.y) / dy,
          b = (high - from.y) / dy;
        first = Math.max(first, Math.min(a, b));
        last = Math.min(last, Math.max(a, b));
        if (first > last) return false;
      }
      const dx = to.x - from.x,
        dz = to.z - from.z,
        length2 = dx * dx + dz * dz;
      const nearest =
        length2 === 0
          ? first
          : Math.max(
              first,
              Math.min(
                last,
                -((from.x - this.hinge.x) * dx + (from.z - this.hinge.z) * dz) /
                  length2,
              ),
            );
      const distance = Math.hypot(
        from.x + nearest * dx - this.hinge.x,
        from.z + nearest * dz - this.hinge.z,
      );
      return distance <= Math.hypot(this.width, this.halfThickness) + radius;
    });
    const blocked = moving && occupied;
    const delta = dt / this.duration;
    const next =
      !moving || blocked
        ? current
        : goal > current
          ? Math.min(goal, current + delta)
          : Math.max(goal, current - delta);
    const angle = (this.side * next * Math.PI) / 2;
    this.body.setNextKinematicTranslation(
      this.frame.toWorld({
        x: this.hinge.x + (this.side * Math.sin(angle) * this.width) / 2,
        y: this.hinge.y,
        z: this.hinge.z + (this.side * Math.cos(angle) * this.width) / 2,
      }),
    );
    this.body.setNextKinematicRotation(
      this.frame.rotationToWorld({
        x: 0,
        y: Math.sin(angle / 2),
        z: 0,
        w: Math.cos(angle / 2),
      }),
    );
    return blocked;
  }
}
