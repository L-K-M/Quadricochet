import { describe, expect, it } from "vitest";
import {
  compareEventOrder,
  quantizeHitFraction,
  type EventOrderKey,
} from "../src/core/events";

describe("event ordering", () => {
  const key = (
    priority: EventOrderKey["priority"],
    fraction: number,
  ): EventOrderKey => ({
    tick: 7,
    microstep: 0,
    hitFraction: quantizeHitFraction(fraction),
    priority,
    featureId: "device",
    ballId: "ball",
    sequence: 0,
  });

  it("resolves timestamps before event priority and priority only at ties", () => {
    const events = [
      key("admission", 0.5),
      key("flipper", 0.8),
      key("timer", 0.5),
      key("drain", 0.5),
    ];
    expect(
      events.sort(compareEventOrder).map((event) => event.priority),
    ).toEqual(["drain", "timer", "admission", "flipper"]);
  });

  it("rejects invalid fractions", () => {
    expect(() => quantizeHitFraction(Number.NaN)).toThrow();
    expect(() => quantizeHitFraction(1.1)).toThrow();
  });
});
