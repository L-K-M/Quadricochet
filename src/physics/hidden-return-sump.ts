import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { cornerFrame, cornerPoint } from "../table/corners";

/** Sloping sump toward an under-playfield hidden return. */
export function buildHiddenReturnSump(
  world: RAPIER.World,
  player: PlayerId,
): RAPIER.Collider[] {
  const frame = cornerFrame(player);
  const side = player === 1 || player === 3 ? 1 : -1;
  const right = new THREE.Vector3(
    frame.right.x,
    frame.right.y,
    frame.right.z,
  ).multiplyScalar(side);
  const normal = new THREE.Vector3(
    frame.normal.x,
    frame.normal.y,
    frame.normal.z,
  );
  const across = new THREE.Vector3().crossVectors(right, normal);
  const straight = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(right, normal, across),
  );
  const angle = Math.atan(0.4);
  const down = right
    .clone()
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(normal, -Math.sin(angle));
  const up = right
    .clone()
    .multiplyScalar(Math.sin(angle))
    .addScaledVector(normal, Math.cos(angle));
  const slope = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(down, up, across),
  );
  const colliders: RAPIER.Collider[] = [];
  const add = (
    u: number,
    s: number,
    h: number,
    hx: number,
    hy: number,
    hz: number,
    rotation: THREE.Quaternion,
  ) => {
    const p = cornerPoint(frame, u, side * s, h);
    colliders.push(
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(p.x, p.y, p.z)
          .setRotation(rotation)
          .setFriction(0.12),
      ),
    );
  };
  add(-0.01, 0.025, -0.104, 0.14, 0.004, 0.045, slope);
  // Keep the sump walls below the playable surface; raised wall tops can
  // support an undrained ball beside a shooter and trap it there.
  add(-0.052, 0.025, -0.105, 0.14, 0.095, 0.005, straight);
  add(0.036, 0.025, -0.105, 0.14, 0.095, 0.005, straight);
  add(-0.01, -0.11, -0.105, 0.005, 0.095, 0.046, straight);
  add(-0.01, 0.16, -0.105, 0.005, 0.095, 0.046, straight);
  return colliders;
}
