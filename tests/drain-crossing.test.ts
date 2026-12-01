import { describe, expect, it } from "vitest";
import { drainCrossing } from "../src/physics/drains";
import { cornerFrame, cornerPoint } from "../src/table/corners";
describe("drain crossing", () => {
  it("detects downward center crossings in the aperture but not flyovers", () => {
    for (const player of [1, 2, 3, 4] as const) {
      const f = cornerFrame(player),
        high = cornerPoint(f, 0, 0, 0.05),
        low = cornerPoint(f, 0, 0, -0.05);
      expect(drainCrossing(high, low, player)).not.toBeNull();
      expect(
        drainCrossing(
          cornerPoint(f, 0, 0.1, 0.05),
          cornerPoint(f, 0, 0.1, -0.05),
          player,
        ),
      ).toBeNull();
      expect(drainCrossing(low, high, player)).toBeNull();
    }
  });
});
