export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
export interface SwitchPlane {
  center: Vec3;
  normal: Vec3;
  horizontal: Vec3;
  vertical: Vec3;
  halfWidth: number;
  halfHeight: number;
  direction: 1 | -1;
}
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const subtract = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.x - b.x,
  y: a.y - b.y,
  z: a.z - b.z,
});
/** Return the time fraction of a center-plane crossing within a 3D switch aperture. */
export function sweptSwitch(
  from: Vec3,
  to: Vec3,
  plane: SwitchPlane,
  radius: number,
): number | null {
  const numbers = [
    from.x,
    from.y,
    from.z,
    to.x,
    to.y,
    to.z,
    plane.center.x,
    plane.center.y,
    plane.center.z,
    plane.normal.x,
    plane.normal.y,
    plane.normal.z,
    plane.horizontal.x,
    plane.horizontal.y,
    plane.horizontal.z,
    plane.vertical.x,
    plane.vertical.y,
    plane.vertical.z,
    plane.halfWidth,
    plane.halfHeight,
    radius,
  ];
  if (
    !numbers.every(Number.isFinite) ||
    radius < 0 ||
    plane.halfWidth <= 0 ||
    plane.halfHeight <= 0
  )
    throw new RangeError("Invalid switch geometry");
  const { normal, horizontal, vertical } = plane;
  const unit = (v: Vec3) => Math.abs(dot(v, v) - 1) < 1e-6;
  if (
    !unit(normal) ||
    !unit(horizontal) ||
    !unit(vertical) ||
    Math.abs(dot(normal, horizontal)) > 1e-6 ||
    Math.abs(dot(normal, vertical)) > 1e-6 ||
    Math.abs(dot(horizontal, vertical)) > 1e-6 ||
    (plane.direction !== 1 && plane.direction !== -1)
  )
    throw new RangeError("Switch basis must be orthonormal");
  const a = dot(subtract(from, plane.center), plane.normal),
    b = dot(subtract(to, plane.center), plane.normal);
  if (plane.direction * a >= 0 || plane.direction * b < 0 || a === b)
    return null;
  const fraction = -a / (b - a);
  const point = {
    x: from.x + (to.x - from.x) * fraction,
    y: from.y + (to.y - from.y) * fraction,
    z: from.z + (to.z - from.z) * fraction,
  };
  const offset = subtract(point, plane.center);
  if (
    Math.abs(dot(offset, plane.horizontal)) > plane.halfWidth + radius ||
    Math.abs(dot(offset, plane.vertical)) > plane.halfHeight + radius
  )
    return null;
  return fraction;
}
