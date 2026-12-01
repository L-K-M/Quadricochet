import { describe, expect, it } from "vitest";
import { BallSearchWatch } from "../src/core/ball-search";
describe("ball search detection", () => {
  it("waits five seconds and exempts a legal cradle", () => {
    const watch = new BallSearchWatch();
    const point = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 1199; i++)
      expect(watch.sample(point, 0, false, false)).toBe(false);
    expect(watch.sample(point, 0, false, false)).toBe(true);
    expect(watch.sample(point, 0, false, true)).toBe(false);
    expect(watch.sample(point, 0, false, false)).toBe(false);
  });
  it("does not search ordinary measurable rolling", () => {
    const watch = new BallSearchWatch();
    let due = false;
    for (let i = 0; i < 1200; i++)
      due = watch.sample({ x: i * 0.00002, y: 0, z: 0 }, 0.005, false, false);
    expect(due).toBe(false);
  });
});
