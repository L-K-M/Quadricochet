import { describe, expect, it } from "vitest";
import { deviceValue, parseDeviceValue, Seats } from "../src/input/seats";
import { InputObserver } from "../src/input/observer";
import { ComputerLevel } from "../src/ai/computer-player";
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

describe("computer seats", () => {
  it("can fill several seats, start ready and stay ready", () => {
    const seats = new Seats();
    seats.assign(1, { kind: "keyboard", layout: 1 });
    seats.assign(2, { kind: "computer", level: ComputerLevel.Hard });
    seats.assign(3, { kind: "computer", level: ComputerLevel.Hard });
    expect(seats.get(2).ready).toBe(true);
    expect(seats.isComputer(3)).toBe(true);
    expect(seats.isComputer(1)).toBe(false);
    seats.ready(1);
    seats.clearReadiness();
    expect(seats.get(1).ready).toBe(false);
    expect(seats.get(2).ready).toBe(true);
  });

  it("round-trips device form values and rejects unknown ones", () => {
    for (const device of [
      { kind: "keyboard", layout: 3 },
      { kind: "gamepad", index: 0 },
      { kind: "computer", level: ComputerLevel.Easy },
    ] as const)
      expect(parseDeviceValue(deviceValue(device))).toEqual(device);
    for (const value of [
      "",
      "keyboard:9",
      "gamepad:",
      "computer:expert",
      "x:1",
    ])
      expect(parseDeviceValue(value)).toBeNull();
  });

  it("records a computer seat's buttons like any device's", () => {
    const observer = new InputObserver([
      { kind: "keyboard", layout: 1 },
      { kind: "computer", level: ComputerLevel.Normal },
      { kind: "computer", level: ComputerLevel.Normal },
      null,
    ]);
    observer.computer(2, { left: true, right: false, launch: false }, 1);
    observer.computer(2, { left: true, right: false, launch: false }, 2);
    expect(observer.consume(5)).toEqual([
      { tick: 5, sequence: 0, player: 2, action: "left", pressed: true },
    ]);
    expect(() =>
      observer.computer(1, { left: true, right: false, launch: false }, 3),
    ).toThrow();
  });
});

describe("touch seats", () => {
  it("lets one screen serve several seats that each need a person to ready", () => {
    const seats = new Seats();
    seats.assign(1, { kind: "touch" });
    seats.assign(2, { kind: "touch" });
    expect(seats.get(1).ready).toBe(false);
    seats.ready(1);
    seats.clearReadiness();
    expect(seats.get(1).ready).toBe(false);
    expect(seats.isComputer(1)).toBe(false);
    expect(parseDeviceValue(deviceValue({ kind: "touch" }))).toEqual({
      kind: "touch",
    });
    expect(parseDeviceValue("touch:1")).toBeNull();
  });

  it("records on-screen buttons like any device's", () => {
    const observer = new InputObserver([
      { kind: "touch" },
      { kind: "touch" },
      { kind: "keyboard", layout: 3 },
      null,
    ]);
    observer.touch(2, { left: false, right: false, launch: true }, 1);
    observer.touch(1, { left: false, right: true, launch: false }, 2);
    expect(observer.consume(7)).toEqual([
      { tick: 7, sequence: 0, player: 2, action: "launch", pressed: true },
      { tick: 7, sequence: 1, player: 1, action: "right", pressed: true },
    ]);
    expect(() =>
      observer.touch(3, { left: true, right: false, launch: false }, 3),
    ).toThrow();
  });
});
