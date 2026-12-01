import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { hasFiniteBallMotion, isCenteredBall } from "./ball-identity";

type Vector = { x: number; y: number; z: number };
export type SwitchMotion = { from: Vector; velocity: Vector; dt: number };

// Rapier's solver allows a small positive gap at a real impact. Both shape
// queries must agree; solver-contact presence alone can precede touch by cm.
const SWITCH_SLOP = 0.0003;
const compatible = (a: number, b: number) =>
  ((a >>> 16) & b & 0xffff) !== 0 && ((b >>> 16) & a & 0xffff) !== 0;

/** Search pulses require present physical contact, not a predicted impact. */
export function searchSwitchContact(
  world: RAPIER.World,
  hardware: RAPIER.Collider,
  ball: { id: string; body: RAPIER.RigidBody; collider: RAPIER.Collider },
): RAPIER.ShapeContact | null {
  if (
    !hardware.isValid() ||
    !isCenteredBall(world, ball, true) ||
    !hasFiniteBallMotion(ball.body) ||
    world.getCollider(hardware.handle) !== hardware ||
    !ball.body.isEnabled() ||
    !ball.collider.isEnabled() ||
    !hardware.isEnabled() ||
    // Search devices are fixed world colliders. Reject parented hardware
    // rather than consulting a potentially stale propagated collider pose.
    hardware.parent() !== null ||
    ball.collider.isSensor() ||
    hardware.isSensor() ||
    ((hardware.activeCollisionTypes() | ball.collider.activeCollisionTypes()) &
      RAPIER.ActiveCollisionTypes.DYNAMIC_FIXED) ===
      0 ||
    !compatible(hardware.collisionGroups(), ball.collider.collisionGroups()) ||
    !compatible(hardware.solverGroups(), ball.collider.solverGroups())
  )
    return null;
  const center = ball.body.translation(),
    colliderCenter = ball.collider.translation();
  if (
    Math.hypot(
      center.x - colliderCenter.x,
      center.y - colliderCenter.y,
      center.z - colliderCenter.z,
    ) > 0.000001
  )
    return null;
  const a = hardware.contactCollider(ball.collider, 0);
  const b = ball.collider.contactCollider(hardware, 0);
  if (
    !a ||
    !b ||
    a.distance > 0 ||
    b.distance > 0 ||
    a.distance < -0.001 ||
    b.distance < -0.001 ||
    a.normal1.x * b.normal1.x +
      a.normal1.y * b.normal1.y +
      a.normal1.z * b.normal1.z >
      -0.99
  )
    return null;
  if (
    ![
      a.distance,
      b.distance,
      a.point1.x,
      a.point1.y,
      a.point1.z,
      a.normal1.x,
      a.normal1.y,
      a.normal1.z,
      b.normal1.x,
      b.normal1.y,
      b.normal1.z,
    ].every(Number.isFinite)
  )
    return null;
  return a;
}
export function contactSwitchEvidence(
  world: RAPIER.World,
  hardware: RAPIER.Collider,
  ball: RAPIER.Collider,
  impulse: number,
  motion?: SwitchMotion,
): { inside: boolean; impact: boolean } {
  const a = hardware.contactCollider(ball, SWITCH_SLOP);
  const b = ball.contactCollider(hardware, SWITCH_SLOP);
  const inside =
    !!a && !!b && a.distance <= SWITCH_SLOP && b.distance <= SWITCH_SLOP;
  if (!(Number.isFinite(impulse) && impulse > 0))
    return { inside, impact: false };
  if (inside && a.distance <= 0 && b.distance <= 0)
    return { inside, impact: true };
  const current = ball.translation();
  const motions: { from: Vector; delta: Vector; local?: boolean }[] = [];
  if (inside) {
    const distance = Math.max(a.distance, b.distance) + 0.000001;
    motions.push({
      from: current,
      local: true,
      delta: {
        x: -a.normal1.x * distance,
        y: -a.normal1.y * distance,
        z: -a.normal1.z * distance,
      },
    });
  } else if (
    motion &&
    Number.isFinite(motion.dt) &&
    motion.dt > 0 &&
    [
      motion.from.x,
      motion.from.y,
      motion.from.z,
      motion.velocity.x,
      motion.velocity.y,
      motion.velocity.z,
    ].every(Number.isFinite)
  ) {
    motions.push(
      {
        from: motion.from,
        delta: {
          x: current.x - motion.from.x,
          y: current.y - motion.from.y,
          z: current.z - motion.from.z,
        },
      },
      {
        from: motion.from,
        delta: {
          x: motion.velocity.x * motion.dt,
          y: motion.velocity.y * motion.dt,
          z: motion.velocity.z * motion.dt,
        },
      },
    );
  }
  const impact = motions.some(({ from, delta, local }) => {
    const hit = local
      ? { time_of_impact: 1 }
      : hardware.castShape(
          { x: 0, y: 0, z: 0 },
          ball.shape,
          from,
          ball.rotation(),
          delta,
          0,
          1,
          true,
        );
    if (!hit) return false;
    let blocked = false;
    world.forEachCollider((other) => {
      if (
        blocked ||
        other.handle === hardware.handle ||
        other.handle === ball.handle ||
        !other.isEnabled() ||
        other.isSensor() ||
        (other.parent() && !other.parent()!.isEnabled()) ||
        !compatible(other.collisionGroups(), ball.collisionGroups()) ||
        !compatible(other.solverGroups(), ball.solverGroups())
      )
        return;
      // A post-step pose alone cannot locate a moving obstacle earlier in the
      // step. Conservatively decline this fallback on another moving impact.
      if (other.parent() && !other.parent()!.isFixed()) {
        world.contactPair(other, ball, (manifold) => {
          for (let i = 0; i < manifold.numContacts(); i++)
            if (manifold.contactImpulse(i) > 0) blocked = true;
        });
        if (blocked) return;
      }
      if (local) {
        const near = other.contactCollider(ball, 0.000001);
        if (
          near &&
          near.distance <= 0.000001 &&
          near.normal1.x * delta.x +
            near.normal1.y * delta.y +
            near.normal1.z * delta.z <
            -1e-10
        ) {
          blocked = true;
          return;
        }
      }
      let obstruction = other.castShape(
        { x: 0, y: 0, z: 0 },
        ball.shape,
        from,
        ball.rotation(),
        delta,
        0,
        1,
        true,
      );
      if (!obstruction || obstruction.time_of_impact > hit.time_of_impact)
        return;
      if (obstruction.time_of_impact <= 1e-7) {
        const normal = new THREE.Vector3()
          .copy(obstruction.normal1)
          .applyQuaternion(new THREE.Quaternion().copy(other.rotation()));
        const length = Math.hypot(delta.x, delta.y, delta.z);
        if (length > 0 && normal.dot(delta) / length >= -1e-5) {
          // The first hit can be a tangent floor in a mesh that also has a
          // later blocking wall. Search past the initial penetration.
          obstruction = other.castShape(
            { x: 0, y: 0, z: 0 },
            ball.shape,
            from,
            ball.rotation(),
            delta,
            0,
            1,
            false,
          );
          if (!obstruction || obstruction.time_of_impact > hit.time_of_impact)
            return;
          if (obstruction.time_of_impact <= 1e-7) {
            // A complex shape may contain another feature hidden by a
            // repeated tangent hit; do not claim it is clear.
            if (
              [
                RAPIER.ShapeType.TriMesh,
                RAPIER.ShapeType.Compound,
                RAPIER.ShapeType.Polyline,
                RAPIER.ShapeType.HeightField,
                RAPIER.ShapeType.Voxels,
              ].includes(other.shape.type)
            )
              blocked = true;
            return;
          }
        }
      }
      blocked = true;
    });
    return !blocked;
  });
  return { inside, impact };
}
