import { describe, expect, it } from "vitest";
import { InputObserver } from "../src/input/observer";
import { CommandQueue } from "../src/input/commands";
import { defaultPreferences } from "../src/settings/preferences";
describe("input observer", () => {
  it("records keyboard edges without conflating seats or repeats", () => {
    const input = new InputObserver([
      { kind: "keyboard", layout: 1 },
      { kind: "keyboard", layout: 2 },
      null,
      null,
    ]);
    input.key("KeyQ", true, 1);
    input.key("KeyQ", true, 2);
    input.key("KeyQ", false, 3);
    expect(
      input.consume(12).map((c) => [c.player, c.action, c.pressed]),
    ).toEqual([
      [1, "left", true],
      [1, "left", false],
    ]);
  });
  it("reports a missing assigned gamepad", () => {
    const input = new InputObserver([
      { kind: "gamepad", index: 4 },
      null,
      null,
      null,
    ]);
    expect(input.samplePads([], 0)).toEqual([1]);
  });
  it("copies analog hysteresis across observer replacement without aliasing", () => {
    const devices = [{ kind: "gamepad" as const, index: 0 }, null, null, null];
    const first = new InputObserver(devices);
    const buttons = Array.from({ length: 16 }, () => ({
      pressed: false,
      value: 0,
    }));
    buttons[6].value = 0.6;
    first.samplePads([{ index: 0, buttons }], 0);
    const saved = first.padHistory(1);
    const next = new InputObserver(devices);
    next.seedPadHistory(1, saved);
    saved.heldButtons[6] = false;
    expect(first.padHistory(1).heldButtons[6]).toBe(true);
    buttons[6].value = 0.45;
    next.samplePads([{ index: 0, buttons }], 1);
    expect(next.consume(0)).toEqual([
      expect.objectContaining({ player: 1, action: "left", pressed: true }),
    ]);
  });
  it("uses the assigned seat's gamepad mapping without affecting another seat", () => {
    const preferences = defaultPreferences();
    preferences.gamepads[1].left = [2];
    const input = new InputObserver(
      [
        { kind: "gamepad", index: 0 },
        { kind: "gamepad", index: 1 },
        null,
        null,
      ],
      preferences.keys,
      preferences.gamepads,
    );
    const buttons = Array.from({ length: 16 }, (_, index) => ({
      pressed: index === 2,
      value: index === 2 ? 1 : 0,
    }));
    input.samplePads(
      [
        { index: 0, buttons },
        { index: 1, buttons },
      ],
      1,
    );
    expect(
      input.consume(1).map((c) => [c.player, c.action, c.pressed]),
    ).toEqual([[1, "left", true]]);
  });
  it("forgets a stale held key after focus loss", () => {
    const input = new InputObserver([
      { kind: "keyboard", layout: 1 },
      null,
      null,
      null,
    ]);
    input.key("KeyE", true, 1);
    input.consume(0);
    input.clear();
    expect(
      input.snapshot(1).find((event) => event.action === "launch")?.pressed,
    ).toBe(false);
    input.key("KeyE", true, 2);
    expect(input.consume(1)).toEqual([
      expect.objectContaining({ action: "launch", pressed: true }),
    ]);
  });
  it("orders the restored state before fresh edges with a continuous command sequence", () => {
    const input = new InputObserver([
      { kind: "keyboard", layout: 1 },
      null,
      null,
      null,
    ]);
    input.key("KeyQ", true, 1);
    expect(input.consume(0)[0].sequence).toBe(0);
    input.clear();
    const baseline = input.snapshot(1);
    input.key("KeyQ", true, 2);
    input.key("KeyQ", false, 3);
    const commands = input.consume(1, baseline);
    expect(commands.map(({ sequence }) => sequence)).toEqual([1, 2, 3, 4, 5]);
    expect(
      commands
        .filter((command) => command.action === "left")
        .map((command) => command.pressed),
    ).toEqual([false, true, false]);
    expect(input.consume(2)).toEqual([]);
  });
  it("keeps command numbers increasing when a device observer is replaced", () => {
    const queue = new CommandQueue();
    const devices = [
      { kind: "keyboard" as const, layout: 1 as const },
      null,
      null,
      null,
    ];
    const first = new InputObserver(devices, undefined, undefined, queue);
    first.key("KeyQ", true, 1);
    expect(first.consume(0)[0].sequence).toBe(0);
    const next = new InputObserver(devices, undefined, undefined, queue);
    next.key("KeyW", true, 2);
    expect(next.consume(1)[0].sequence).toBe(1);
  });
  it("orders a keyboard edge before a later gamepad observation", () => {
    const input = new InputObserver([
      { kind: "keyboard", layout: 1 },
      { kind: "gamepad", index: 0 },
      null,
      null,
    ]);
    input.key("KeyQ", true, 100);
    const buttons = Array.from({ length: 16 }, (_, index) => ({
      pressed: index === 4,
      value: index === 4 ? 1 : 0,
    }));
    input.samplePads([{ index: 0, buttons }], 101);
    expect(
      input.consume(0).map(({ player, action }) => [player, action]),
    ).toEqual([
      [1, "left"],
      [2, "left"],
    ]);
  });
});
