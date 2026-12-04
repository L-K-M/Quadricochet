import {
  DEFAULT_KEYS,
  gamepadActions,
  keyboardActions,
  defaultGamepadBinding,
  type Actions,
  type KeyBinding,
  type GamepadBinding,
  type GamepadHysteresis,
} from "./bindings";
import { CommandQueue, type Action, type InputCommand } from "./commands";
import type { Device } from "./seats";
import type { PlayerId } from "../core/scoring";
const players: PlayerId[] = [1, 2, 3, 4];
const actions: Action[] = ["left", "right", "launch"];
const empty = (): Actions => ({ left: false, right: false, launch: false });
export interface PadSnapshot {
  index: number;
  buttons: readonly { value: number; pressed: boolean }[];
}
/** Convert fresh device observations to recorded commands without replaying old hardware samples. */
export class InputObserver {
  private readonly keys = new Set<string>();
  private states: Actions[] = players.map(empty);
  private triggers = players.map(() => ({
    leftTrigger: false,
    rightTrigger: false,
    heldButtons: {} as Record<number, boolean>,
  }));
  constructor(
    private readonly devices: readonly (Device | null)[],
    private readonly bindings: Record<PlayerId, KeyBinding> = DEFAULT_KEYS,
    private readonly padBindings: Record<PlayerId, GamepadBinding> = {
      1: defaultGamepadBinding(),
      2: defaultGamepadBinding(),
      3: defaultGamepadBinding(),
      4: defaultGamepadBinding(),
    },
    private readonly queue: CommandQueue = new CommandQueue(),
  ) {
    if (devices.length !== 4) throw new RangeError("Expected four seats");
    const identities = devices.flatMap((d) =>
      !d || d.kind === "computer" || d.kind === "touch"
        ? []
        : [d.kind === "keyboard" ? `k${d.layout}` : `g${d.index}`],
    );
    if (new Set(identities).size !== identities.length)
      throw new Error("Duplicate device assignment");
  }
  key(code: string, pressed: boolean, time: number): void {
    if (this.keys.has(code) === pressed) return;
    if (pressed) this.keys.add(code);
    else this.keys.delete(code);
    for (const player of players) {
      const d = this.devices[player - 1];
      if (d?.kind === "keyboard")
        this.update(
          player,
          keyboardActions(this.keys, this.bindings[d.layout]),
          time,
        );
    }
  }
  samplePads(pads: readonly PadSnapshot[], time: number): PlayerId[] {
    const missing: PlayerId[] = [];
    for (const player of players) {
      const d = this.devices[player - 1];
      if (d?.kind !== "gamepad") continue;
      const pad = pads.find((p) => p.index === d.index);
      if (!pad) {
        missing.push(player);
        continue;
      }
      const result = gamepadActions(
        pad.buttons,
        this.triggers[player - 1],
        this.padBindings[player],
      );
      this.triggers[player - 1] = {
        leftTrigger: result.leftTrigger,
        rightTrigger: result.rightTrigger,
        heldButtons: result.heldButtons,
      };
      this.update(player, result.actions, time);
    }
    return missing;
  }
  /** Buttons a computer seat holds now; recorded like any device's. */
  computer(player: PlayerId, next: Actions, time: number): void {
    if (this.devices[player - 1]?.kind !== "computer")
      throw new Error("Not a computer seat");
    this.update(player, next, time);
  }
  /** Buttons held on a touch seat's on-screen pad; recorded like any device's. */
  touch(player: PlayerId, next: Actions, time: number): void {
    if (this.devices[player - 1]?.kind !== "touch")
      throw new Error("Not a touch seat");
    this.update(player, next, time);
  }
  /** Copy sampled analog history when the same assigned pad enters a new view. */
  padHistory(player: PlayerId): GamepadHysteresis {
    const state = this.triggers[player - 1];
    return { ...state, heldButtons: { ...state.heldButtons } };
  }
  seedPadHistory(player: PlayerId, state: Readonly<GamepadHysteresis>): void {
    this.triggers[player - 1] = {
      ...state,
      heldButtons: { ...state.heldButtons },
    };
  }
  consume(
    tick: number,
    baseline: readonly InputCommand[] = [],
  ): InputCommand[] {
    return this.queue.consume(tick, baseline);
  }
  discardPending(): void {
    this.queue.clear();
  }
  snapshot(tick: number): InputCommand[] {
    const result: InputCommand[] = [];
    for (const player of players)
      if (this.devices[player - 1])
        for (const action of actions)
          result.push({
            tick,
            sequence: result.length,
            player,
            action,
            pressed: this.states[player - 1][action],
          });
    return result;
  }
  clear(): void {
    this.queue.clear();
    this.keys.clear();
    this.states = players.map(empty);
    this.triggers = players.map(() => ({
      leftTrigger: false,
      rightTrigger: false,
      heldButtons: {} as Record<number, boolean>,
    }));
  }
  private update(player: PlayerId, next: Actions, time: number): void {
    const previous = this.states[player - 1];
    for (const action of actions)
      if (previous[action] !== next[action])
        this.queue.observe(player, action, next[action], time);
    this.states[player - 1] = { ...next };
  }
}
