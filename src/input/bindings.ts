import type { PlayerId } from "../core/scoring";
export interface Actions {
  left: boolean;
  right: boolean;
  launch: boolean;
}
export interface KeyBinding {
  left: string;
  right: string;
  launch: string;
}
export interface GamepadBinding {
  left: number[];
  right: number[];
  launch: number[];
}
export interface GamepadHysteresis {
  leftTrigger: boolean;
  rightTrigger: boolean;
  heldButtons: Record<number, boolean>;
}
export function defaultGamepadBinding(): GamepadBinding {
  return { left: [4, 6], right: [5, 7], launch: [0] };
}
export const DEFAULT_KEYS: Readonly<Record<PlayerId, Readonly<KeyBinding>>> =
  Object.freeze({
    1: Object.freeze({ left: "KeyQ", right: "KeyW", launch: "KeyE" }),
    2: Object.freeze({ left: "KeyU", right: "KeyI", launch: "KeyO" }),
    3: Object.freeze({ left: "KeyJ", right: "KeyK", launch: "KeyL" }),
    4: Object.freeze({ left: "KeyA", right: "KeyS", launch: "KeyD" }),
  });
export const INPUT_VERSION = 1;
/** Keep keyboard navigation and menu cancellation available. */
export function isReservedKey(code: string): boolean {
  return ["Escape", "Tab", "Enter", "NumpadEnter"].includes(code);
}
export function keyboardActions(
  keys: ReadonlySet<string>,
  binding: Readonly<KeyBinding>,
): Actions {
  return {
    left: keys.has(binding.left),
    right: keys.has(binding.right),
    launch: keys.has(binding.launch),
  };
}
export function trigger(value: number, held: boolean): boolean {
  if (!Number.isFinite(value)) return false;
  return held ? value > 0.4 : value >= 0.55;
}
/** Apply the same hysteresis to standard and remapped gamepad buttons. */
export function gamepadButtonPressed(
  button: { value: number; pressed: boolean } | undefined,
  held: boolean,
): boolean {
  const state = button ?? { value: 0, pressed: false };
  const analog = state.value > 0 && state.value < 1;
  return analog
    ? trigger(state.value, held)
    : state.pressed || trigger(state.value, held);
}
/** Standard mapping: shoulder buttons 4/5, triggers 6/7, south button 0. */
export function gamepadActions(
  buttons: readonly { value: number; pressed: boolean }[],
  previous: {
    leftTrigger: boolean;
    rightTrigger: boolean;
    heldButtons?: Readonly<Record<number, boolean>>;
  },
  binding: Readonly<GamepadBinding> = defaultGamepadBinding(),
): {
  actions: Actions;
  leftTrigger: boolean;
  rightTrigger: boolean;
  heldButtons: Record<number, boolean>;
} {
  const button = (index: number) =>
    buttons[index] ?? { value: 0, pressed: false };
  const heldButtons: Record<number, boolean> = {};
  for (const index of new Set([
    ...binding.left,
    ...binding.right,
    ...binding.launch,
    6,
    7,
  ])) {
    const state = button(index);
    const held =
      previous.heldButtons?.[index] ??
      (index === 6
        ? previous.leftTrigger
        : index === 7
          ? previous.rightTrigger
          : false);
    heldButtons[index] = gamepadButtonPressed(state, held);
  }
  const leftTrigger = heldButtons[6];
  const rightTrigger = heldButtons[7];
  return {
    actions: {
      left: binding.left.some((index) => heldButtons[index]),
      right: binding.right.some((index) => heldButtons[index]),
      launch: binding.launch.some((index) => heldButtons[index]),
    },
    leftTrigger,
    rightTrigger,
    heldButtons,
  };
}
