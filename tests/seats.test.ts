import { describe, expect, it } from "vitest";
import { Seats } from "../src/input/seats";
describe("seat assignments", () => {
  it("rejects duplicate devices and clears all readiness on disconnect", () => {
    const seats = new Seats();
    seats.assign(1, { kind: "gamepad", index: 0 });
    seats.assign(2, { kind: "keyboard", layout: 2 });
    expect(() => seats.assign(3, { kind: "gamepad", index: 0 })).toThrow();
    seats.ready(1);
    seats.ready(2);
    expect(seats.allReady([1, 2])).toBe(true);
    expect(seats.disconnect(0)).toBe(1);
    expect(seats.allReady([1, 2])).toBe(false);
    expect(seats.get(2).ready).toBe(false);
    expect(seats.get(1).device).toBeNull();
  });
});
