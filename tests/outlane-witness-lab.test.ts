import { expect, it } from "vitest";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { outlaneWitness } from "./helpers/outlane-witness-lab";
import { outlaneInsideSump } from "../src/physics/outlane-lab";

it.each([1, 2, 3, 4] as const)(
  "witnesses only inward passage through the low trough at corner %s",
  (player) => {
    const f = cornerFrame(player),
      side = player === 1 || player === 3 ? 1 : -1;
    const point = (u: number, s: number, h: number) =>
      cornerPoint(f, u, side * s, h);
    const entry = point(0.04, 0.3, -0.09),
      exit = point(0.04, 0.24, -0.09);
    expect(outlaneWitness(entry, exit, player)).not.toBeNull();
    expect(outlaneWitness(exit, entry, player)).toBeNull();
    expect(
      outlaneWitness(point(0.04, 0.3, 0.04), point(0.04, 0.24, 0.04), player),
    ).toBeNull();
    expect(
      outlaneWitness(point(0.2, 0.3, -0.09), point(0.2, 0.24, -0.09), player),
    ).toBeNull();
    expect(
      outlaneWitness(point(0.04, 0.3, -0.09), point(0.04, 0.29, -0.09), player),
    ).toBeNull();
  },
);

it.each([1, 2, 3, 4] as const)(
  "requires the entire ball to reach the covered sump at corner %s",
  (player) => {
    const frame = cornerFrame(player),
      side = player === 1 || player === 3 ? 1 : -1;
    expect(
      outlaneInsideSump(cornerPoint(frame, -0.01, side * 0.13, -0.2), player),
    ).toBe(true);
    expect(
      outlaneInsideSump(cornerPoint(frame, -0.01, side * 0.15, -0.2), player),
    ).toBe(false);
    expect(
      outlaneInsideSump(cornerPoint(frame, -0.05, side * 0.13, -0.2), player),
    ).toBe(false);
    expect(
      outlaneInsideSump(cornerPoint(frame, -0.01, side * 0.13, 0.05), player),
    ).toBe(false);
  },
);
