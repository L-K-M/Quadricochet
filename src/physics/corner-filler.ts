import RAPIER from "@dimforge/rapier3d-compat";
import { cornerFrame } from "../table/corners";
import type { PlayerId } from "../core/scoring";
import { HALF_DEPTH, HALF_WIDTH } from "../table/crown";

export type Point = { x: number; z: number };
export interface CornerFiller {
  readonly collider: RAPIER.Collider;
  readonly vertices: Float32Array;
  readonly indices: Uint32Array;
}

/** Visible solid chamfer sealing the inaccessible mathematical corner. */
export function installCornerFillers(world: RAPIER.World): CornerFiller[] {
  return ([1, 2, 3, 4] as PlayerId[]).map((player) => {
    const frame = cornerFrame(player);
    const length = Math.hypot(frame.inward.x, frame.inward.z);
    const nx = frame.inward.x / length,
      nz = frame.inward.z / length;
    // Horizontal projection of the drain frame: leave 55 mm behind its origin.
    const distance = (p: Point) =>
      (p.x - frame.origin.x) * nx + (p.z - frame.origin.z) * nz + 0.055;
    const rectangle: Point[] = [
      { x: -HALF_WIDTH, z: -HALF_DEPTH },
      { x: HALF_WIDTH, z: -HALF_DEPTH },
      { x: HALF_WIDTH, z: HALF_DEPTH },
      { x: -HALF_WIDTH, z: HALF_DEPTH },
    ];
    const polygon: Point[] = [];
    for (let i = 0; i < rectangle.length; i++) {
      const a = rectangle[i],
        b = rectangle[(i + 1) % rectangle.length];
      const da = distance(a),
        db = distance(b);
      if (da <= 0) polygon.push(a);
      if (da <= 0 !== db <= 0) {
        const t = da / (da - db);
        polygon.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      }
    }
    return verticalPrism(world, polygon, -0.04, 0.45);
  });
}

/**
 * Solid vertical prism over a convex floor polygon, as a collider plus
 * render mesh. List the polygon with the angle in the x-z plane increasing,
 * like the table outline (-x,-z), (+x,-z), (+x,+z), (-x,+z).
 */
export function verticalPrism(
  world: RAPIER.World,
  polygon: readonly Point[],
  bottom: number,
  top: number,
): CornerFiller {
  if (polygon.length < 3) throw new Error("Invalid filler polygon");
  const vertices = new Float32Array(
    polygon.flatMap((p) => [p.x, bottom, p.z, p.x, top, p.z]),
  );
  const triangles: number[] = [];
  for (let i = 1; i < polygon.length - 1; i++) {
    triangles.push(1, 2 * (i + 1) + 1, 2 * i + 1);
    triangles.push(0, 2 * i, 2 * (i + 1));
  }
  for (let i = 0; i < polygon.length; i++) {
    const j = (i + 1) % polygon.length;
    triangles.push(2 * i, 2 * i + 1, 2 * j + 1, 2 * i, 2 * j + 1, 2 * j);
  }
  const shape = RAPIER.ColliderDesc.convexHull(vertices);
  if (!shape) throw new Error("Could not build filler hull");
  const collider = world.createCollider(shape);
  return { collider, vertices, indices: new Uint32Array(triangles) };
}
