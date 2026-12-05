import { describe, expect, it } from "vitest";
import { portableAtan2 } from "../src/core/portable-math";

/** Distance between two doubles in units of the larger one's last place. */
function ulps(a: number, b: number): number {
  if (Object.is(a, b)) return 0;
  const scale = Math.max(Math.abs(a), Math.abs(b), Number.MIN_VALUE);
  return Math.abs(a - b) / (scale * Number.EPSILON);
}

describe("portable atan2", () => {
  it("matches Math.atan2 to within one last-place unit", () => {
    // A fixed linear congruential sequence keeps the sample reproducible.
    let state = 12345;
    const next = () => {
      state = (state * 1103515245 + 12345) % 2 ** 31;
      return state / 2 ** 31;
    };
    let worst = 0;
    for (let i = 0; i < 20000; i++) {
      const y = (next() - 0.5) * 2 ** Math.floor(next() * 40 - 20),
        x = (next() - 0.5) * 2 ** Math.floor(next() * 40 - 20);
      worst = Math.max(worst, ulps(portableAtan2(y, x), Math.atan2(y, x)));
    }
    expect(worst).toBeLessThanOrEqual(1);
  });

  it("follows Math.atan2 at zeros, infinities and extreme ratios", () => {
    const values = [
      0,
      -0,
      1,
      -1,
      0.5,
      -2.5,
      1e-300,
      -1e300,
      Number.MIN_VALUE,
      Infinity,
      -Infinity,
      NaN,
    ];
    for (const y of values)
      for (const x of values) {
        const expected = Math.atan2(y, x),
          actual = portableAtan2(y, x);
        if (Number.isNaN(expected) || expected === 0)
          expect(actual, `atan2(${y}, ${x})`).toBe(expected);
        else
          expect(
            ulps(actual, expected),
            `atan2(${y}, ${x})`,
          ).toBeLessThanOrEqual(1);
      }
  });
});
