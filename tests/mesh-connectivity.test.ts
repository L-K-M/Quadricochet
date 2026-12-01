import { describe, expect, it } from "vitest";
import { bakeDrainMesh } from "../src/table/drain-mesh";
describe("drain mesh connectivity", () => {
  it("has no unpaired interior edges", () => {
    const { positions, indices } = bakeDrainMesh();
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
