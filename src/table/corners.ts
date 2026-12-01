import { crownGradient, crownHeight } from "./crown";
import type { PlayerId } from "../core/scoring";
export interface Vector {
  x: number;
  y: number;
  z: number;
}
export interface CornerFrame {
  origin: Vector;
  inward: Vector;
  right: Vector;
  normal: Vector;
}
const signs: Record<PlayerId, [number, number]> = {
  1: [-1, -1],
  2: [1, -1],
  3: [1, 1],
  4: [-1, 1],
};
function normalize(v: Vector): Vector {
  const length = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}
function cross(a: Vector, b: Vector): Vector {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
/** Analytic starting frame. The final pocket collar must be baked and validated separately. */
export function cornerFrame(player: PlayerId): CornerFrame {
  const [sx, sz] = signs[player];
  const x = sx * 1.02,
    z = sz * 0.51;
  const g = crownGradient(x, z);
  const normal = normalize({ x: -g.x, y: 1, z: -g.z });
  const inward = normalize({ x: g.x, y: g.x * g.x + g.z * g.z, z: g.z });
  const right = normalize(cross(inward, normal));
  return { origin: { x, y: crownHeight(x, z), z }, inward, right, normal };
}
export function cornerPoint(
  frame: CornerFrame,
  u: number,
  s: number,
  height = 0,
): Vector {
  return {
    x:
      frame.origin.x +
      frame.inward.x * u +
      frame.right.x * s +
      frame.normal.x * height,
    y:
      frame.origin.y +
      frame.inward.y * u +
      frame.right.y * s +
      frame.normal.y * height,
    z:
      frame.origin.z +
      frame.inward.z * u +
      frame.right.z * s +
      frame.normal.z * height,
  };
}
