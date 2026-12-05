import { describe, expect, it } from "vitest";
import {
  BALL_RADIUS,
  FLIPPER_STROKE,
  FlipperMotion,
  MAX_FLIPPER_REACH,
  LAB_PHYSICS_HZ,
  PEAK_ANGULAR_SPEED,
  RAISE_TIME_S,
  requiredMicrosteps,
} from "../src/physics/flipper";

describe("kinematic flipper motion", () => {
  it("raises and returns within calibrated stroke times, with bounded tip travel", () => {
    const flipper = new FlipperMotion();
    flipper.setPressed(true);
    let previous = flipper.angle;
    const raiseSteps = Math.ceil(RAISE_TIME_S * LAB_PHYSICS_HZ);
    for (let i = 0; i < raiseSteps; i++) {
      const angle = flipper.step();
      expect(angle).toBeGreaterThanOrEqual(previous);
      expect((angle - previous) * MAX_FLIPPER_REACH).toBeLessThan(
        BALL_RADIUS / 2,
      );
      expect(Math.abs(flipper.angularVelocity)).toBeLessThanOrEqual(
        PEAK_ANGULAR_SPEED,
      );
      if (i === raiseSteps - 2) expect(angle).toBeLessThan(FLIPPER_STROKE);
      previous = angle;
    }
    expect(flipper.angle).toBe(FLIPPER_STROKE);
    flipper.setPressed(false);
    for (let i = 0; i < Math.ceil(0.09 * LAB_PHYSICS_HZ); i++) flipper.step();
    expect(flipper.angle).toBe(0);
  });
  it("reverses from the current pose without teleporting", () => {
    const flipper = new FlipperMotion();
    flipper.setPressed(true);
    for (let i = 0; i < 10; i++) flipper.step();
    const before = flipper.angle;
    flipper.setPressed(false);
    expect(flipper.angle).toBe(before);
    expect(flipper.step()).toBeLessThan(before);
    const reversed = flipper.angle;
    flipper.setPressed(true);
    expect(flipper.angle).toBe(reversed);
    expect(flipper.step()).toBeGreaterThan(reversed);
  });
  it("preserves stroke duration with four microsteps", () => {
    const flipper = new FlipperMotion(4);
    flipper.setPressed(true);
    const raiseSteps = Math.ceil(RAISE_TIME_S * 2 * LAB_PHYSICS_HZ);
    for (let i = 0; i < raiseSteps - 1; i++) flipper.step();
    expect(flipper.angle).toBeLessThan(FLIPPER_STROKE);
    flipper.step();
    expect(flipper.angle).toBe(FLIPPER_STROKE);
  });
  it("derives the fixed microstep requirement", () => {
    expect(requiredMicrosteps(PEAK_ANGULAR_SPEED)).toBe(2);
    expect(requiredMicrosteps(25)).toBe(2);
    expect(requiredMicrosteps(50)).toBe(4);
    expect(() => requiredMicrosteps(NaN)).toThrow();
  });
});
