import { describe, expect, it } from "vitest";
import { MATCH_TICKS, TickClock } from "../src/core/clock";

describe("tick clock", () => {
  it("expires at the beginning of the specified tick, once", () => {
    const clock = new TickClock();
    clock.startTimer("lock", 2);
    expect(clock.collectDue()).toEqual([]);
    clock.advance();
    expect(clock.collectDue()).toEqual([]);
    clock.advance();
    expect(() => clock.advance()).toThrow();
    expect(clock.collectDue()).toEqual([
      {
        id: "lock",
        tick: 2,
        microstep: 0,
        hitFraction: 0,
        priority: "timer",
        featureId: "lock",
        ballId: "",
        sequence: 0,
      },
    ]);
    expect(clock.collectDue()).toEqual([]);
  });

  it("advances only on request and orders simultaneous expiries by stable id", () => {
    const clock = new TickClock();
    clock.startTimer("z", 1);
    clock.startTimer("a", 1);
    expect(clock.collectDue()).toEqual([]);
    expect(clock.collectDue()).toEqual([]);
    clock.advance();
    expect(clock.collectDue().map((event) => event.id)).toEqual(["a", "z"]);
  });

  it("validates timers and exposes the match duration", () => {
    const clock = new TickClock();
    expect(() => clock.startTimer("invalid", 0)).toThrow();
    clock.startTimer("one", 1);
    expect(() => clock.startTimer("one", 2)).toThrow();
    expect(clock.cancelTimer("one")).toBe(true);
    expect(MATCH_TICKS).toBe(43200);
  });
});
