import { describe, expect, it } from "vitest";
import {
  crownGradient,
  crownHeight,
  HALF_DEPTH,
  HALF_WIDTH,
} from "../src/table/crown";

describe("construction crown", () => {
  it("has the specified central elevation and four symmetric corners", () => {
    expect(crownHeight(0, 0)).toBeCloseTo(0.117, 12);
    for (const x of [-HALF_WIDTH, HALF_WIDTH]) {
      for (const z of [-HALF_DEPTH, HALF_DEPTH])
        expect(crownHeight(x, z)).toBeCloseTo(0, 12);
    }
    expect(crownHeight(0.4, 0.3)).toBe(crownHeight(-0.4, -0.3));
  });

  it("points uphill towards the crown and rejects invalid coordinates", () => {
    const gradient = crownGradient(0.4, -0.3);
    expect(gradient.x).toBeLessThan(0);
    expect(gradient.z).toBeGreaterThan(0);
    expect(() => crownHeight(2, 0)).toThrow();
    expect(() => crownHeight(Number.NaN, 0)).toThrow();
  });
});
