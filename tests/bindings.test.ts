import { describe, expect, it } from "vitest";
import {
  DEFAULT_KEYS,
  gamepadActions,
  keyboardActions,
  trigger,
} from "../src/input/bindings";
describe("input binding", () => {
  it("isolates physical keyboard codes between seats", () => {
    const keys = new Set(["KeyQ", "KeyI"]);
    expect(keyboardActions(keys, DEFAULT_KEYS[1])).toEqual({
      left: true,
      right: false,
      launch: false,
    });
    expect(keyboardActions(keys, DEFAULT_KEYS[2])).toEqual({
      left: false,
      right: true,
      launch: false,
    });
  });
  it("uses trigger hysteresis and combines shoulder input", () => {
    expect(trigger(0.54, false)).toBe(false);
    expect(trigger(0.55, false)).toBe(true);
    expect(trigger(0.41, true)).toBe(true);
    expect(trigger(0.4, true)).toBe(false);
    const buttons = Array.from({ length: 8 }, () => ({
      value: 0,
      pressed: false,
    }));
    buttons[4].pressed = true;
    buttons[6].value = 0.7;
    expect(
      gamepadActions(buttons, { leftTrigger: false, rightTrigger: false })
        .actions.left,
    ).toBe(true);
    buttons[4].pressed = false;
    buttons[6].value = 0.45;
    expect(
      gamepadActions(buttons, { leftTrigger: false, rightTrigger: false })
        .actions.left,
    ).toBe(false);
  });
  it("maps each selected button independently and preserves analog hysteresis", () => {
    const buttons = Array.from({ length: 16 }, () => ({
      value: 0,
      pressed: false,
    }));
    const binding = { left: [2, 10], right: [3], launch: [11] };
    buttons[10] = { value: 0.5, pressed: true };
    expect(
      gamepadActions(
        buttons,
        { leftTrigger: false, rightTrigger: false },
        binding,
      ).actions.left,
    ).toBe(false);
    buttons[10].pressed = false;
    buttons[10].value = 0.7;
    let state = gamepadActions(
      buttons,
      { leftTrigger: false, rightTrigger: false },
      binding,
    );
    expect(state.actions).toEqual({ left: true, right: false, launch: false });
    buttons[10].value = 0.45;
    buttons[11].pressed = true;
    state = gamepadActions(buttons, state, binding);
    expect(state.actions).toEqual({ left: true, right: false, launch: true });
    buttons[10].value = 0.4;
    state = gamepadActions(buttons, state, binding);
    expect(state.actions.left).toBe(false);
  });
});
