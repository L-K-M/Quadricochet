import RAPIER from "@dimforge/rapier3d-compat";
import type { PlayerId } from "../core/scoring";
import { crownGradient, crownHeight } from "../table/crown";

export interface RampPoint {
  x: number;
  y: number;
  z: number;
}
export interface RampApproachLayout {
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  endHeight: number;
}
const DEFAULT_LAYOUT: RampApproachLayout = {
  startX: -0.462,
  startZ: -0.272,
  endX: -0.08,
  endZ: -0.54,
  endHeight: 0.215,
};

/** Provisional approach geometry only. It does not include a junction or output. */
export function rampApproachPoints(
  player: PlayerId,
  layout: RampApproachLayout = DEFAULT_LAYOUT,
): RampPoint[] {
  if (
    ![1, 2, 3, 4].includes(player) ||
    ![
      layout.startX,
      layout.startZ,
      layout.endX,
      layout.endZ,
      layout.endHeight,
    ].every(Number.isFinite) ||
    Math.abs(layout.startX) > 1.2 ||
    Math.abs(layout.startZ) > 0.675 ||
    Math.abs(layout.endX) > 1.2 ||
    Math.abs(layout.endZ) > 0.675 ||
    layout.endHeight < 0 ||
    layout.endHeight > 0.45 ||
    Math.hypot(layout.endX - layout.startX, layout.endZ - layout.startZ) < 0.05
  )
    throw new RangeError("Invalid experimental ramp approach");
  const sx = player === 1 || player === 4 ? 1 : -1;
  const sz = player === 1 || player === 2 ? 1 : -1;
  const points = [
    {
      x: layout.startX,
      z: layout.startZ,
      y: crownHeight(layout.startX, layout.startZ),
    },
    { x: layout.endX, z: layout.endZ, y: layout.endHeight },
  ];
  return points.map(({ x, y, z }) => ({ x: x * sx, y, z: z * sz }));
}

export function buildRampApproach(
  world: RAPIER.World,
  player: PlayerId,
  layout: RampApproachLayout = DEFAULT_LAYOUT,
): { collider: RAPIER.Collider; vertices: Float32Array; indices: Uint32Array } {
  const [start, end] = rampApproachPoints(player, layout);
  const dx = end.x - start.x,
    dz = end.z - start.z,
    length = Math.hypot(dx, dz);
  const ux = dx / length,
    uz = dz / length,
    sx = -uz,
    sz = ux;
  const gradient = crownGradient(start.x, start.z);
  const along = gradient.x * ux + gradient.z * uz,
    across = gradient.x * sx + gradient.z * sz;
  const vertices: number[] = [],
    indices: number[] = [];
  const subdivisions = 32,
    halfWidth = 0.025;
  for (let i = 0; i <= subdivisions; i++) {
    const t = i / subdivisions,
      t2 = t * t,
      t3 = t2 * t;
    const height =
      (2 * t3 - 3 * t2 + 1) * start.y +
      (t3 - 2 * t2 + t) * length * along +
      (-2 * t3 + 3 * t2) * end.y;
    const x = start.x + dx * t,
      z = start.z + dz * t;
    for (const offset of [-halfWidth, halfWidth]) {
      const y = height + offset * across * (1 - t) * (1 - t);
      vertices.push(x + sx * offset, y, z + sz * offset);
      vertices.push(x + sx * offset, y + 0.035, z + sz * offset);
      vertices.push(x + sx * offset, y - 0.006, z + sz * offset);
    }
  }
  for (let i = 0; i < subdivisions; i++) {
    const a = i * 6,
      b = (i + 1) * 6;
    // Top, underside, and vertical guide walls. No collision caps interrupt a seam.
    indices.push(a, a + 3, b, a + 3, b + 3, b);
    indices.push(a + 2, b + 2, a + 5, a + 5, b + 2, b + 5);
    indices.push(a, b, a + 1, a + 1, b, b + 1);
    indices.push(a + 3, a + 4, b + 3, a + 4, b + 4, b + 3);
  }
  const positions = new Float32Array(vertices),
    triangles = new Uint32Array(indices);
  const collider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(positions, triangles).setFriction(0.1),
  );
  return { collider, vertices: positions, indices: triangles };
}
