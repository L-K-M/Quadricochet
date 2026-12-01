import { describe, expect, it } from "vitest";
import { collaredHeight } from "../src/table/collared-height";
import { cornerFrame, cornerPoint } from "../src/table/corners";
describe("experimental surface", () => {
  it("continues to rise along the corner fall line", () => {
    for (const player of [1, 2, 3, 4] as const) {
      const frame = cornerFrame(player);
      let previous = -Infinity;
      for (let i = 0; i <= 50; i++) {
        const p = cornerPoint(frame, i / 100, 0);
        const height = collaredHeight(p.x, p.z);
        expect(height).toBeGreaterThan(previous);
        previous = height;
      }
    }
  });
});
