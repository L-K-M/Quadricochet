import RAPIER from "@dimforge/rapier3d-compat";
import { sweptCuboids } from "./swept-cuboids";

/** Conservative sampled overlap check for the service hardware fixtures. */
export function physicalOverlap(
  a: RAPIER.Collider,
  b: RAPIER.Collider,
): boolean {
  if (
    a.shape.type === RAPIER.ShapeType.Cuboid &&
    b.shape.type === RAPIER.ShapeType.Cuboid
  ) {
    const ah = a.halfExtents()!,
      bh = b.halfExtents()!,
      ap = a.translation(),
      bp = b.translation();
    // A bounding-sphere rejection is safe for every orientation and avoids
    // the full separating-axis calculation for distant parts.
    const reach = Math.hypot(ah.x, ah.y, ah.z) + Math.hypot(bh.x, bh.y, bh.z);
    if (Math.hypot(ap.x - bp.x, ap.y - bp.y, ap.z - bp.z) >= reach)
      return false;
    return sweptCuboids(a, b, { x: 0, y: 0, z: 0 }) !== null;
  }
  const contact = a.contactCollider(b, 0);
  return Boolean(contact && contact.distance < -0.0001);
}
