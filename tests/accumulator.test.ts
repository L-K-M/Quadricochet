import { describe, expect, it } from "vitest";
import { FixedAccumulator } from "../src/core/accumulator";

describe("fixed time accumulator", () => {
  it("carries a short stall across frames without skipping ticks", () => {
    const scheduler = new FixedAccumulator();
    let ticks = 0;
    const step = () => ticks++;
    scheduler.frame(0, step);
    expect(scheduler.frame(100, step).ticks).toBe(12);
    expect(scheduler.frame(116.6666667, step).ticks).toBe(12);
    scheduler.frame(133.3333334, step);
    expect(ticks).toBe(32);
  });
  it("detects a slowdown that crosses a two-second boundary", () => {
    const scheduler = new FixedAccumulator();
    let now = 0;
    scheduler.frame(now, () => {});
    for (let i = 0; i < 60; i++) scheduler.frame((now += 1000 / 60), () => {});
    let paused = false;
    for (let i = 0; i < 40 && !paused; i++)
      paused = scheduler.frame((now += 56), () => {}).performancePause;
    expect(paused).toBe(true);
  });
  it("pauses on a long gap and discards suspended time", () => {
    const scheduler = new FixedAccumulator();
    let ticks = 0;
    const step = () => ticks++;
    scheduler.frame(0, step);
    expect(scheduler.frame(251, step).performancePause).toBe(true);
    scheduler.frame(5000, step);
    scheduler.frame(5010, step);
    expect(ticks).toBe(0);
    scheduler.reset();
    scheduler.frame(6000, step);
    scheduler.frame(6010, step);
    expect(ticks).toBe(2);
  });
  it("stops immediately after an incomplete or terminal tick", () => {
    const scheduler = new FixedAccumulator();
    let calls = 0;
    scheduler.frame(0, () => {});
    expect(
      scheduler.frame(50, () => {
        calls++;
        return "incomplete";
      }).ticks,
    ).toBe(0);
    expect(calls).toBe(1);
    scheduler.reset();
    scheduler.frame(100, () => {});
    expect(
      scheduler.frame(150, () => {
        calls++;
        return "stop";
      }).ticks,
    ).toBe(1);
    expect(calls).toBe(2);
  });
});
