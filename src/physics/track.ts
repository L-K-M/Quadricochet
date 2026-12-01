import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
export interface TrackPart {
  readonly collider: RAPIER.Collider;
  readonly half: { x: number; y: number; z: number };
}
/** Builds a physical open trough from piecewise-linear center points in metres. */
export function buildTrack(
  world: RAPIER.World,
  points: readonly { x: number; y: number; z: number }[],
  width = 0.05,
  railHeight = 0.024,
): TrackPart[] {
  if (
    points.length < 2 ||
    !Number.isFinite(width) ||
    width < 0.0405 ||
    !Number.isFinite(railHeight) ||
    railHeight <= 0
  )
    throw new RangeError("Invalid track");
  const parts: TrackPart[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = new THREE.Vector3(
        points[i - 1].x,
        points[i - 1].y,
        points[i - 1].z,
      ),
      b = new THREE.Vector3(points[i].x, points[i].y, points[i].z),
      direction = b.clone().sub(a),
      length = direction.length();
    if (!Number.isFinite(length) || length < 0.001)
      throw new RangeError("Invalid track segment");
    direction.normalize();
    const normal = new THREE.Vector3(0, 1, 0)
      .addScaledVector(direction, -direction.y)
      .normalize();
    if (normal.lengthSq() < 0.99)
      throw new RangeError("Vertical track segment");
    const lateral = new THREE.Vector3()
      .crossVectors(direction, normal)
      .normalize();
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(direction, normal, lateral),
      ),
      center = a.add(b).multiplyScalar(0.5);
    for (const [height, offset, hx, hy, hz] of [
      [-0.003, 0, length / 2, 0.003, width / 2],
      [railHeight / 2, -width / 2 - 0.003, length / 2, railHeight / 2, 0.003],
      [railHeight / 2, width / 2 + 0.003, length / 2, railHeight / 2, 0.003],
    ]) {
      const p = center
          .clone()
          .addScaledVector(normal, height)
          .addScaledVector(lateral, offset),
        half = { x: hx, y: hy, z: hz };
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(p.x, p.y, p.z)
          .setRotation(rotation)
          .setFriction(0.1),
      );
      parts.push({ collider, half });
    }
  }
  return parts;
}
