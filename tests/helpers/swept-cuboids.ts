import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";

/** Continuous separating-axis test for translated, fixed-orientation cuboids. */
export function sweptCuboids(
  a: RAPIER.Collider,
  b: RAPIER.Collider,
  movement: { x: number; y: number; z: number },
): number | null {
  const basis = (collider: RAPIER.Collider) => {
    const q = collider.rotation();
    const rotation = new THREE.Quaternion(q.x, q.y, q.z, q.w);
    return [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 1),
    ].map((v) => v.applyQuaternion(rotation));
  };
  const aa = basis(a),
    bb = basis(b),
    ah = a.halfExtents(),
    bh = b.halfExtents();
  if (!ah || !bh) throw new Error("Swept cuboid check requires cuboids");
  const ae = [ah.x, ah.y, ah.z],
    be = [bh.x, bh.y, bh.z];
  const center = new THREE.Vector3()
    .copy(b.translation())
    .sub(new THREE.Vector3().copy(a.translation()));
  const motion = new THREE.Vector3().copy(movement);
  const axes = [
    ...aa,
    ...bb,
    ...aa.flatMap((x) => bb.map((y) => new THREE.Vector3().crossVectors(x, y))),
  ];
  let enter = 0,
    exit = 1;
  for (const axis of axes) {
    if (axis.lengthSq() < 1e-12) continue;
    axis.normalize();
    // Ignore at most 10 micrometres of contact penetration, consistent with
    // the existing collider clearance tolerance; this does not permit overlap
    // large enough to accommodate any part of a ball.
    const radius =
      ae.reduce((sum, half, i) => sum + half * Math.abs(aa[i].dot(axis)), 0) +
      be.reduce((sum, half, i) => sum + half * Math.abs(bb[i].dot(axis)), 0) -
      0.00001;
    const d = center.dot(axis),
      speed = motion.dot(axis);
    if (Math.abs(speed) < 1e-12) {
      if (Math.abs(d) >= radius) return null;
      continue;
    }
    const t0 = (d - radius) / speed,
      t1 = (d + radius) / speed;
    enter = Math.max(enter, Math.min(t0, t1));
    exit = Math.min(exit, Math.max(t0, t1));
    if (enter >= exit) return null;
  }
  return enter;
}
