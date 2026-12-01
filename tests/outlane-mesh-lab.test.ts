import { describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { bakeDrainMesh } from "../src/table/drain-mesh";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { validateDrainData } from "../src/table/validate-drain";
import {
  DRAIN_S_MAX,
  DRAIN_S_MIN,
  DRAIN_U_MAX,
  DRAIN_U_MIN,
} from "../src/table/drain-aperture";
describe("experimental outlane mesh connectivity", () => {
  it("has no unpaired interior edges", () => {
    const { positions, indices } = bakeDrainMesh({ experimentalOutlane: true });
    const edges = new Map<string, number>();
    for (let i = 0; i < indices.length; i += 3)
      for (let j = 0; j < 3; j++) {
        const a = indices[i + j],
          b = indices[i + ((j + 1) % 3)];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    for (const [key, count] of edges) {
      expect(count).toBeLessThanOrEqual(2);
      if (count !== 1) continue;
      const [a, b] = key.split(",").map(Number);
      const ax = positions[3 * a],
        az = positions[3 * a + 2],
        dx = positions[3 * b] - ax,
        dz = positions[3 * b + 2] - az;
      const mx = ax + dx / 2,
        mz = az + dz / 2,
        epsilon = 0.000002;
      const outer =
        Math.abs(Math.abs(mx) - 1.2) < epsilon ||
        Math.abs(Math.abs(mz) - 0.675) < epsilon;
      const opening = ([1, 2, 3, 4] as const).some((player) => {
        const f = cornerFrame(player),
          x = mx - f.origin.x,
          z = mz - f.origin.z;
        const det = f.inward.x * f.right.z - f.inward.z * f.right.x;
        const u = (x * f.right.z - z * f.right.x) / det;
        const s = (f.inward.x * z - f.inward.z * x) / det;
        const side = player === 1 || player === 3 ? 1 : -1;
        const onRect = (loU: number, hiU: number, loS: number, hiS: number) =>
          u >= loU - epsilon &&
          u <= hiU + epsilon &&
          s * side >= loS - epsilon &&
          s * side <= hiS + epsilon &&
          (Math.abs(u - loU) < epsilon ||
            Math.abs(u - hiU) < epsilon ||
            Math.abs(s * side - loS) < epsilon ||
            Math.abs(s * side - hiS) < epsilon);
        return (
          onRect(DRAIN_U_MIN, DRAIN_U_MAX, DRAIN_S_MIN, DRAIN_S_MAX) ||
          onRect(0.025, 0.15, 0.307, 0.36)
        );
      });
      expect(
        outer || opening,
        `unexpected open edge ${key} at ${mx},${mz}`,
      ).toBe(true);
      const length2 = dx * dx + dz * dz;
      for (let v = 0; v < positions.length / 3; v++) {
        if (v === a || v === b) continue;
        const x = positions[3 * v] - ax,
          z = positions[3 * v + 2] - az,
          t = (x * dx + z * dz) / length2;
        if (
          t > 0.0001 &&
          t < 0.9999 &&
          Math.abs(x * dz - z * dx) / Math.sqrt(length2) < 1e-7
        )
          throw new Error(`T junction at ${key} vertex ${v}`);
      }
    }
  });
});

it("preserves the ordinary surface while opening all four experimental mouths", async () => {
  await RAPIER.init();
  const mesh = bakeDrainMesh({ experimentalOutlane: true });
  validateDrainData({
    version: 1,
    positions: Array.from(mesh.positions),
    indices: Array.from(mesh.indices),
  });
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  try {
    const surface = world.createCollider(
      RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices),
    );
    for (const player of [1, 2, 3, 4] as const) {
      const side = player === 1 || player === 3 ? 1 : -1,
        frame = cornerFrame(player);
      const cast = (s: number) => {
        const p = cornerPoint(frame, 0.12, side * s);
        return surface.castRay(
          new RAPIER.Ray({ x: p.x, y: 1, z: p.z }, { x: 0, y: -1, z: 0 }),
          2,
          true,
        );
      };
      expect(cast(0.325)).toBeLessThan(0);
      expect(cast(0.3)).toBeGreaterThan(0);
      expect(cast(0.375)).toBeGreaterThan(0);
    }
  } finally {
    world.free();
  }
});
