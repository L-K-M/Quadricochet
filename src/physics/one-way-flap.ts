import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { BallSweep } from "./meter-gate";
import { replayBody } from "./replay-body";

/** Visible motor-driven shooter stop. It moves only when its swept envelope is empty. */
export class OneWayFlap {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private readonly base: THREE.Quaternion;
  private readonly inverse: THREE.Quaternion;
  private requested = false;
  constructor(
    world: RAPIER.World,
    private readonly hinge: { x: number; y: number; z: number },
    rotation: { x: number; y: number; z: number; w: number },
    readonly length = 0.05,
  ) {
    if (!Number.isFinite(length) || length <= 0)
      throw new RangeError("Invalid flap length");
    this.base = new THREE.Quaternion(
      rotation.x,
      rotation.y,
      rotation.z,
      rotation.w,
    ).normalize();
    this.inverse = this.base.clone().invert();
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(hinge.x, hinge.y, hinge.z)
        .setRotation(this.base),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.003, length / 2, 0.025)
        .setTranslation(0, -length / 2, 0)
        .setCollisionGroups(0x00020001),
      this.body,
    );
  }
  get openness(): number {
    const q = this.body.rotation(),
      relative = this.inverse
        .clone()
        .multiply(new THREE.Quaternion(q.x, q.y, q.z, q.w));
    return Math.max(
      0,
      Math.min(1, (2 * Math.atan2(relative.z, relative.w)) / (Math.PI / 2)),
    );
  }
  requestOpen(open: boolean): void {
    this.requested = open;
  }
  replayState() {
    return { requested: this.requested, body: replayBody(this.body) };
  }
  step(dt: number, balls: readonly BallSweep[]): boolean {
    // Rejecting a replacement must also cancel any uncommitted rotation.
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
      target = this.requested ? 1 : 0;
    const moving = Math.abs(target - current) > 1e-6;
    const occupied = balls.some(({ from, to, radius }) => {
      const local = (p: { x: number; y: number; z: number }) =>
        new THREE.Vector3(
          p.x - this.hinge.x,
          p.y - this.hinge.y,
          p.z - this.hinge.z,
        ).applyQuaternion(this.inverse);
      const a = local(from),
        b = local(to);
      const overlaps = (x: number, y: number, low: number, high: number) =>
        Math.max(x, y) >= low && Math.min(x, y) <= high;
      return (
        overlaps(a.x, b.x, -0.003 - radius, this.length + 0.003 + radius) &&
        overlaps(a.y, b.y, -this.length - radius, radius) &&
        overlaps(a.z, b.z, -0.025 - radius, 0.025 + radius)
      );
    });
    const blocked = moving && occupied,
      delta = dt / 0.1;
    const next =
      !moving || blocked
        ? current
        : target > current
          ? Math.min(target, current + delta)
          : Math.max(target, current - delta);
    const rotation = this.base
      .clone()
      .multiply(
        new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 0, 1),
          (next * Math.PI) / 2,
        ),
      );
    this.body.setNextKinematicRotation(rotation);
    return blocked;
  }
}
