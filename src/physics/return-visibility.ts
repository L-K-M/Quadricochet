import { BALL_RADIUS } from "../simulation/physics/crownWorld";
import { frozenDrainMesh } from "../table/frozen-drain";
import { validateDrainData } from "../table/validate-drain";

type Triangle = {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  cx: number;
  cy: number;
  cz: number;
  denominator: number;
};
const WIDTH = 48,
  DEPTH = 27,
  HALF_WIDTH = 1.2,
  HALF_DEPTH = 0.675;
type Edge = { ax: number; az: number; bx: number; bz: number };
type Surface = { cells: Triangle[][]; boundary: Edge[]; minimumHeight: number };
let cached: Surface | null = null;
function column(x: number): number {
  return Math.max(
    0,
    Math.min(
      WIDTH - 1,
      Math.floor(((x + HALF_WIDTH) * WIDTH) / (2 * HALF_WIDTH)),
    ),
  );
}
function row(z: number): number {
  return Math.max(
    0,
    Math.min(
      DEPTH - 1,
      Math.floor(((z + HALF_DEPTH) * DEPTH) / (2 * HALF_DEPTH)),
    ),
  );
}

/** Index the exact frozen rendering mesh in its overhead projection. */
function surface(): Surface {
  if (cached) return cached;
  const { positions, indices } = frozenDrainMesh();
  cached = indexSurface(positions, indices);
  return cached;
}

function indexSurface(positions: Float32Array, indices: Uint32Array): Surface {
  const cells: Triangle[][] = Array.from({ length: WIDTH * DEPTH }, () => []);
  const edges = new Map<string, { count: number; a: number; b: number }>();
  let minimumHeight = Infinity;
  for (let i = 1; i < positions.length; i += 3)
    minimumHeight = Math.min(minimumHeight, positions[i]);
  for (let i = 0; i < indices.length; i += 3) {
    for (const [a, b] of [
      [indices[i], indices[i + 1]],
      [indices[i + 1], indices[i + 2]],
      [indices[i + 2], indices[i]],
    ]) {
      const low = Math.min(a, b),
        high = Math.max(a, b),
        key = `${low}:${high}`;
      const previous = edges.get(key);
      if (previous) previous.count++;
      else edges.set(key, { count: 1, a: low, b: high });
    }
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const t: Triangle = {
      ax: positions[a],
      ay: positions[a + 1],
      az: positions[a + 2],
      bx: positions[b],
      by: positions[b + 1],
      bz: positions[b + 2],
      cx: positions[c],
      cy: positions[c + 1],
      cz: positions[c + 2],
      denominator: 0,
    };
    t.denominator =
      (t.bz - t.cz) * (t.ax - t.cx) + (t.cx - t.bx) * (t.az - t.cz);
    if (Math.abs(t.denominator) < 1e-15) continue;
    const x0 = column(Math.min(t.ax, t.bx, t.cx)),
      x1 = column(Math.max(t.ax, t.bx, t.cx));
    const z0 = row(Math.min(t.az, t.bz, t.cz)),
      z1 = row(Math.max(t.az, t.bz, t.cz));
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) cells[z * WIDTH + x].push(t);
  }
  const boundary = [...edges.values()]
    .filter((edge) => edge.count === 1)
    .map(({ a, b }) => ({
      ax: positions[a * 3],
      az: positions[a * 3 + 2],
      bx: positions[b * 3],
      bz: positions[b * 3 + 2],
    }));
  return { cells, boundary, minimumHeight };
}

function covered(mesh: Surface, x: number, z: number, top: number): boolean {
  if (Math.abs(x) > HALF_WIDTH || Math.abs(z) > HALF_DEPTH) return false;
  for (const t of mesh.cells[row(z) * WIDTH + column(x)]) {
    const a =
      ((t.bz - t.cz) * (x - t.cx) + (t.cx - t.bx) * (z - t.cz)) / t.denominator;
    const b =
      ((t.cz - t.az) * (x - t.cx) + (t.ax - t.cx) * (z - t.cz)) / t.denominator;
    const c = 1 - a - b;
    // Include shared triangle edges despite roundoff, without enlarging the
    // drain aperture by a perceptible amount.
    if (
      a >= -1e-9 &&
      b >= -1e-9 &&
      c >= -1e-9 &&
      a * t.ay + b * t.by + c * t.cy > top
    )
      return true;
  }
  return false;
}

/** Build the spatial index during game setup, before real-time simulation. */
export function prepareReturnVisibility(): void {
  surface();
}

/** Require the entire projected sphere to lie inside the frozen surface boundary. */
export function hiddenBelowPlayfield(ball: {
  translation(): { x: number; y: number; z: number };
}): boolean {
  return hiddenBelowSurface(surface(), ball);
}

/** Validate and index the candidate render mesh for visibility checks. */
export function createReturnVisibility(mesh: {
  positions: Float32Array;
  indices: Uint32Array;
}): (ball: { translation(): { x: number; y: number; z: number } }) => boolean {
  validateDrainData({
    version: 1,
    positions: Array.from(mesh.positions),
    indices: Array.from(mesh.indices),
  });
  const indexed = indexSurface(mesh.positions, mesh.indices);
  return (ball) => hiddenBelowSurface(indexed, ball);
}

function hiddenBelowSurface(
  mesh: Surface,
  ball: { translation(): { x: number; y: number; z: number } },
): boolean {
  const p = ball.translation();
  if (p.y >= -0.02) return false;
  if (
    p.y + BALL_RADIUS >= mesh.minimumHeight ||
    !covered(mesh, p.x, p.z, p.y + BALL_RADIUS)
  )
    return false;
  for (const edge of mesh.boundary) {
    const dx = edge.bx - edge.ax,
      dz = edge.bz - edge.az;
    const length = dx * dx + dz * dz;
    const t =
      length === 0
        ? 0
        : Math.max(
            0,
            Math.min(1, ((p.x - edge.ax) * dx + (p.z - edge.az) * dz) / length),
          );
    if (
      Math.hypot(p.x - (edge.ax + t * dx), p.z - (edge.az + t * dz)) <=
      BALL_RADIUS + 1e-7
    )
      return false;
  }
  return true;
}
