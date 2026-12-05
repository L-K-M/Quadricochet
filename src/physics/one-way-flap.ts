import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { BallSweep } from "./meter-gate";
import { replayBody } from "./replay-body";
import { portableAtan2 } from "../core/portable-math";

/**
 * Visible motor-driven shooter stop. It closes only when its swept envelope
 * is empty, and opens only when every ball in the envelope lies below it,
 * so it never moves through a ball.
 */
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
    // Openness drives the next swing, so it must round alike in every
    // runtime or a replay drifts from its recording.
    return Math.max(
      0,
      Math.min(1, (2 * portableAtan2(relative.z, relative.w)) / (Math.PI / 2)),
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
    const local = (p: { x: number; y: number; z: number }) =>
      new THREE.Vector3(
        p.x - this.hinge.x,
        p.y - this.hinge.y,
        p.z - this.hinge.z,
      ).applyQuaternion(this.inverse);
    const angle = (current * Math.PI) / 2;
    // Balls anywhere in the swept envelope block closing. Opening swings
    // the free edge up and away, so it only needs every such ball to lie
    // wholly below the flap's current angle.
    let occupied = false,
      openingClear = true;
    for (const { from, to, radius } of balls) {
      const a = local(from),
        b = local(to);
      const overlaps = (x: number, y: number, low: number, high: number) =>
        Math.max(x, y) >= low && Math.min(x, y) <= high;
      if (
        !overlaps(a.x, b.x, -0.003 - radius, this.length + 0.003 + radius) ||
        !overlaps(a.y, b.y, -this.length - radius, radius) ||
        !overlaps(a.z, b.z, -0.025 - radius, 0.025 + radius)
      )
        continue;
      occupied = true;
      const reach = this.length + 0.003 + radius;
      const below = [a, b, a.clone().add(b).multiplyScalar(0.5)].every((p) => {
        const distance = Math.hypot(p.x, p.y);
        if (distance > reach) return true;
        const halfWidth = Math.asin(Math.min(1, (radius + 0.003) / distance));
        return portableAtan2(p.x, -p.y) + halfWidth < angle;
      });
      if (!below) openingClear = false;
    }
    // A flap caught mid-swing by a ball arriving beneath it backs off to
    // fully open instead of freezing with its edge resting on the ball.
    const direction =
      !moving || !occupied
        ? target - current
        : openingClear && current < 1 - 1e-6
          ? 1
          : 0;
    const blocked =
        moving && Math.sign(direction) !== Math.sign(target - current),
      delta = dt / 0.1;
    const next =
      direction > 0
        ? Math.min(1, current + delta)
        : direction < 0
          ? Math.max(0, current - delta)
          : current;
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
