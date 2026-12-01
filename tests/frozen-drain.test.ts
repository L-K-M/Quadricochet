import { expect, it } from "vitest";
import { bakeDrainMesh } from "../src/table/drain-mesh";
import { frozenDrainMesh } from "../src/table/frozen-drain";
import { validateDrainData } from "../src/table/validate-drain";

it("uses the same detached numeric mesh for the playable table as the generator", () => {
  const expected = bakeDrainMesh();
  const first = frozenDrainMesh();
  const second = frozenDrainMesh();
  expect(first.positions).toEqual(expected.positions);
  expect(first.indices).toEqual(expected.indices);
  first.positions[0] = 123;
  first.indices[0] = 123;
  expect(second.positions[0]).toBe(expected.positions[0]);
  expect(second.indices[0]).toBe(expected.indices[0]);
});

it("rejects malformed data before numeric array coercion", () => {
  const valid = {
    version: 1,
    positions: [0, 0, 0, 0, 0, 1, 1, 0, 0],
    indices: [0, 1, 2],
  };
  expect(() => validateDrainData(valid)).not.toThrow();
  for (const bad of [
    { ...valid, positions: [null, ...valid.positions.slice(1)] },
    { ...valid, positions: [Infinity, ...valid.positions.slice(1)] },
    { ...valid, indices: [0, 1, 1.5] },
    { ...valid, indices: [0, 1, -1] },
    { ...valid, indices: [0, 1, 3] },
    { ...valid, indices: [0, 1, 1] },
    { ...valid, indices: [0, 2, 1] },
    { ...valid, unexpected: true },
  ])
    expect(() => validateDrainData(bad)).toThrow();
});
