import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { cornerFrame, cornerPoint } from "../table/corners";
/** Lab guides behind each drain, angled toward the central aperture. */
export function installCornerBarriers(world: RAPIER.World): RAPIER.Collider[] {
  const colliders: RAPIER.Collider[] = [];
  for (const player of [1, 2, 3, 4] as const)
    for (const side of [-1, 1]) {
      const frame = cornerFrame(player),
        p = cornerPoint(frame, 0.035, side * 0.25, 0.24);
      const x = new THREE.Vector3(
        frame.inward.x,
        frame.inward.y,
        frame.inward.z,
      )
        .multiplyScalar(0.2)
        .addScaledVector(
          new THREE.Vector3(frame.right.x, frame.right.y, frame.right.z),
          side * 0.5,
        )
        .normalize();
      const y = new THREE.Vector3(
          frame.normal.x,
          frame.normal.y,
          frame.normal.z,
        ),
        z = new THREE.Vector3().crossVectors(x, y);
      const q = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(x, y, z),
      );
      colliders.push(
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(Math.hypot(0.2, 0.5) / 2, 0.24, 0.005)
            .setTranslation(p.x, p.y, p.z)
            .setRotation(q),
        ),
      );
    }
  return colliders;
}
/** A contained service sump below each aperture; conveyor and return queues are separate. */
export function installSumps(world: RAPIER.World): RAPIER.Collider[] {
  const colliders: RAPIER.Collider[] = [];
  for (const player of [1, 2, 3, 4] as const) {
    const frame = cornerFrame(player);
    const x = new THREE.Vector3(frame.right.x, frame.right.y, frame.right.z),
      y = new THREE.Vector3(frame.normal.x, frame.normal.y, frame.normal.z),
      z = new THREE.Vector3().crossVectors(x, y);
    const q = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    for (const [u, s, h, hx, hy, hz] of [
      [-0.02, 0, -0.2, 0.07, 0.005, 0.07],
      [-0.02, -0.07, -0.1025, 0.005, 0.0975, 0.07],
      [-0.02, 0.07, -0.1025, 0.005, 0.0975, 0.07],
      [-0.09, 0, -0.1025, 0.07, 0.0975, 0.005],
      [0.05, 0, -0.1025, 0.07, 0.0975, 0.005],
    ]) {
      const p = cornerPoint(frame, u, s, h);
      colliders.push(
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(hx, hy, hz)
            .setTranslation(p.x, p.y, p.z)
            .setRotation(q),
        ),
      );
    }
  }
  return colliders;
}
