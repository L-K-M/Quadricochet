import { describe, expect, it } from "vitest";
import { CradleWatch } from "../src/core/cradle";
describe("cradle detection", () => {
  it("requires support, a held flipper and sustained small motion", () => {
    const watch = new CradleWatch(),
      p = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 119; i++)
      expect(watch.sample(p, 0.01, "f")).toBe(false);
    expect(watch.sample(p, 0.01, "f")).toBe(true);
    expect(watch.sample(p, 0.01, null)).toBe(false);
    expect(watch.sample({ x: 0.006, y: 0, z: 0 }, 0.01, "f")).toBe(false);
  });
});
