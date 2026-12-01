import { describe, expect, it } from "vitest";
import { cornerFrame, cornerPoint } from "../src/table/corners";
describe("corner frame", () => {
  it("uses orthogonal axes on the uphill tangent with symmetric slopes", () => {
    const a = cornerFrame(1),
      b = cornerFrame(2);
    const dot = (
      x: { x: number; y: number; z: number },
      y: { x: number; y: number; z: number },
    ) => x.x * y.x + x.y * y.y + x.z * y.z;
    expect(dot(a.inward, a.normal)).toBeCloseTo(0, 12);
    expect(dot(a.right, a.normal)).toBeCloseTo(0, 12);
    expect(dot(a.inward, a.right)).toBeCloseTo(0, 12);
    expect(a.inward.y).toBeGreaterThan(0);
    expect(a.inward.x).toBeCloseTo(-b.inward.x, 12);
    expect(a.inward.z).toBeCloseTo(b.inward.z, 12);
    expect(cornerPoint(a, 0, 0)).toEqual(a.origin);
  });
});
