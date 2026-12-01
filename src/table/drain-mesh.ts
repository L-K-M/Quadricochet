import { bakeCrown } from "./bakeCrown";
import { cornerFrame, type CornerFrame } from "./corners";
import { collaredHeight } from "./collared-height";
import {
  DRAIN_S_MAX,
  DRAIN_S_MIN,
  DRAIN_U_MAX,
  DRAIN_U_MIN,
} from "./drain-aperture";
type Point = { x: number; z: number };
/** Convert an XZ point to tangent-plane coordinates, using the XZ projection. */
function local(p: Point, f: CornerFrame): { u: number; s: number } {
  const x = p.x - f.origin.x,
    z = p.z - f.origin.z;
  const det = f.inward.x * f.right.z - f.inward.z * f.right.x;
  return {
    u: (x * f.right.z - z * f.right.x) / det,
    s: (f.inward.x * z - f.inward.z * x) / det,
  };
}
function split(
  poly: Point[],
  distance: (p: Point) => number,
): [Point[], Point[]] {
  const inside: Point[] = [],
    outside: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      da = distance(a),
      db = distance(b);
    (da >= 0 ? inside : outside).push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db),
        p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      inside.push(p);
      outside.push(p);
    }
  }
  return [inside, outside];
}
/** Laboratory cutout mesh; collar and sump geometry must be validated separately. */
export function bakeDrainMesh(
  options: { experimentalOutlane?: boolean } = {},
): {
  positions: Float32Array;
  indices: Uint32Array;
} {
  const base = bakeCrown();
  const frames = [cornerFrame(1)];
  const positions: number[] = [],
    indices: number[] = [];
  const vertices = new Map<string, number>();
  function add(p: Point): number {
    const key = `${p.x.toFixed(8)},${p.z.toFixed(8)}`;
    const old = vertices.get(key);
    if (old !== undefined) return old;
    const id = positions.length / 3;
    positions.push(
      p.x,
      collaredHeight(
        Math.max(-1.2, Math.min(1.2, p.x)),
        Math.max(-0.675, Math.min(0.675, p.z)),
      ),
      p.z,
    );
    vertices.set(key, id);
    return id;
  }
  for (let i = 0; i < base.indices.length; i += 3) {
    let polygons: Point[][] = [
      Array.from(base.indices.slice(i, i + 3), (index) => ({
        x: base.positions[index * 3],
        z: base.positions[index * 3 + 2],
      })),
    ];
    if (polygons[0].some((p) => p.x > 0 || p.z > 0)) continue;
    for (const frame of frames) {
      const holes = [
        [
          (p: Point) => local(p, frame).u - DRAIN_U_MIN,
          (p: Point) => DRAIN_U_MAX - local(p, frame).u,
          (p: Point) => local(p, frame).s - DRAIN_S_MIN,
          (p: Point) => DRAIN_S_MAX - local(p, frame).s,
        ],
      ];
      if (options.experimentalOutlane)
        holes.push([
          (p: Point) => local(p, frame).u - 0.025,
          (p: Point) => 0.15 - local(p, frame).u,
          (p: Point) => local(p, frame).s - 0.307,
          (p: Point) => 0.36 - local(p, frame).s,
        ]);
      for (const bounds of holes) {
        for (const bound of bounds) {
          const next: Point[][] = [];
          for (const polygon of polygons) {
            const [inside, outside] = split(polygon, bound);
            if (inside.length >= 3) next.push(inside);
            if (outside.length >= 3) next.push(outside);
          }
          polygons = next;
        }
        polygons = polygons.filter((polygon) => {
          const center = polygon.reduce(
            (acc, p) => ({
              x: acc.x + p.x / polygon.length,
              z: acc.z + p.z / polygon.length,
            }),
            { x: 0, z: 0 },
          );
          return !bounds.every((bound) => bound(center) >= 0);
        });
      }
    }
    for (const polygon of polygons) {
      for (const [sx, sz] of [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ]) {
        const reflected = polygon.map((p) => ({
          x: p.x === 0 ? 0 : p.x * sx,
          z: p.z === 0 ? 0 : p.z * sz,
        }));
        const first = add(reflected[0]);
        for (let j = 1; j + 1 < reflected.length; j++) {
          const b = add(reflected[j]),
            c = add(reflected[j + 1]);
          if (first !== b && b !== c && first !== c) {
            if (sx * sz < 0) indices.push(first, c, b);
            else indices.push(first, b, c);
          }
        }
      }
    }
  }
  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
  };
}
