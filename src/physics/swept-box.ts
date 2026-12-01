import type { BallSweep } from "./meter-gate";
type Point = { x: number; y: number; z: number };
/** Conservative sphere-expanded box intersected over a common time interval. */
export function sweptBox(
  { from, to, radius }: BallSweep,
  min: Point,
  max: Point,
): boolean {
  if (
    ![
      from.x,
      from.y,
      from.z,
      to.x,
      to.y,
      to.z,
      radius,
      min.x,
      min.y,
      min.z,
      max.x,
      max.y,
      max.z,
    ].every(Number.isFinite) ||
    radius <= 0 ||
    min.x > max.x ||
    min.y > max.y ||
    min.z > max.z
  )
    throw new RangeError("Invalid swept box");
  let enter = 0,
    leave = 1;
  for (const axis of ["x", "y", "z"] as const) {
    const delta = to[axis] - from[axis],
      low = min[axis] - radius,
      high = max[axis] + radius;
    if (Math.abs(delta) < 1e-12) {
      if (from[axis] < low || from[axis] > high) return false;
    } else {
      const a = (low - from[axis]) / delta,
        b = (high - from[axis]) / delta;
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
      if (enter > leave) return false;
    }
  }
  return true;
}
