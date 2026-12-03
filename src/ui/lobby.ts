import {
  DEFAULT_KEYS,
  defaultGamepadBinding,
  gamepadActions,
  type Actions,
  type KeyBinding,
  type GamepadBinding,
  type GamepadHysteresis,
} from "../input/bindings";
import { Seats, type Device } from "../input/seats";
import type { PlayerId } from "../core/scoring";
import { focusedKey, restoreFocus } from "./focus";
import { SEAT_GLYPHS, SEAT_NAMES } from "./brand";
export interface LobbyStart {
  mode: "competitive" | "practice";
  seat: PlayerId;
  baseCount: number;
  devices: (Device | null)[];
}
const players: PlayerId[] = [1, 2, 3, 4];
/** Semantic lobby. The caller owns device polling and game lifecycle. */
export class Lobby {
  private seats = new Seats();
  private assignments: (Device | null)[] = [null, null, null, null];
  private practiceSeat: PlayerId = 1;
  private baseCount = 1;
  private connectedPads: number[] = [];
  private pressed = new Set<string>();
  private tested = players.map(() => new Set<keyof Actions>());
  private padStates = new Map<number, Actions>();
  private padHysteresis = new Map<number, GamepadHysteresis>();
  private message = "Test each seat's controls, then ready up.";
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    this.pressed.add(event.code);
    this.updateChecks();
  };
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.pressed.delete(event.code);
    this.updateChecks();
  };
  private readonly onBlur = (): void => {
    this.pressed.clear();
    this.updateChecks();
  };
  private readonly onPadDisconnect = (event: GamepadEvent): void => {
    this.setGamepads(
      this.connectedPads.filter((index) => index !== event.gamepad.index),
    );
  };
  constructor(
    private readonly root: HTMLElement,
    private readonly start: (selection: LobbyStart) => void,
    private readonly bindings: Record<PlayerId, KeyBinding> = DEFAULT_KEYS,
    private readonly settings: () => void = () => {},
    private readonly padBindings: Record<PlayerId, GamepadBinding> = {
      1: defaultGamepadBinding(),
      2: defaultGamepadBinding(),
      3: defaultGamepadBinding(),
      4: defaultGamepadBinding(),
    },
    initialMessage?: string,
  ) {
    if (initialMessage) this.message = initialMessage;
    for (const player of players) {
      const device: Device = { kind: "keyboard", layout: player };
      this.seats.assign(player, device);
      this.assignments[player - 1] = device;
    }
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("gamepaddisconnected", this.onPadDisconnect);
    this.render();
  }
  setGamepads(indices: readonly number[]): void {
    const next = [...new Set(indices)].sort((a, b) => a - b);
    if (next.join(",") === this.connectedPads.join(",")) return;
    for (const index of this.connectedPads)
      if (!next.includes(index)) {
        this.padStates.delete(index);
        this.padHysteresis.delete(index);
        const player = this.seats.disconnect(index);
        if (player) {
          this.assignments[player - 1] = null;
          this.tested[player - 1].clear();
          this.message = `Player ${player}'s controller disconnected. Reassign and ready again.`;
        }
      }
    this.connectedPads = next;
    this.render();
  }
  setGamepadButtons(
    index: number,
    buttons: readonly { value: number; pressed: boolean }[],
  ): void {
    const seat = this.assignments.findIndex(
      (device) => device?.kind === "gamepad" && device.index === index,
    );
    if (seat < 0) return;
    const state = gamepadActions(
      buttons,
      this.padHysteresis.get(index) ?? {
        leftTrigger: false,
        rightTrigger: false,
      },
      this.padBindings[(seat + 1) as PlayerId],
    );
    this.padHysteresis.set(index, {
      leftTrigger: state.leftTrigger,
      rightTrigger: state.rightTrigger,
      heldButtons: state.heldButtons,
    });
    this.padStates.set(index, state.actions);
    this.updateChecks();
  }
  /** Snapshot keys that remain physically held when a game view replaces us. */
  heldKeys(): readonly string[] {
    return [...this.pressed];
  }
  /** Preserve the sampled launch state, including analog hysteresis. */
  heldGamepadLaunches(): readonly number[] {
    return [...this.padStates].flatMap(([index, state]) =>
      state.launch ? [index] : [],
    );
  }
  gamepadHistories(): ReadonlyMap<number, GamepadHysteresis> {
    return new Map(
      [...this.padHysteresis].map(([index, state]) => [
        index,
        { ...state, heldButtons: { ...state.heldButtons } },
      ]),
    );
  }
  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("gamepaddisconnected", this.onPadDisconnect);
    this.root.replaceChildren();
  }
  private render(): void {
    const focus = focusedKey(this.root);
    const helpOpen =
      this.root.querySelector<HTMLDetailsElement>("details")?.open ?? false;
    this.root.innerHTML = `
      <section class="lobby" aria-labelledby="lobby-title">
        <header class="lobby-hero">
          <div>
            <p class="eyebrow">Four corners. One machine.</p>
            <h1 id="lobby-title">Quadricochet</h1>
            <p class="lobby-intro">A shared table for four players. Claim the ball, defend your corner, and send trouble across the playfield.</p>
          </div>
          <div class="lobby-hero-actions">
            <button type="button" class="primary" data-quick-practice data-focus-key="lobby-quick-practice">Quick practice</button>
            <span>Jump in with the selected practice corner.</span>
          </div>
        </header>
        <details>
          <summary data-focus-key="lobby-help">How to play</summary>
          <div class="help-grid">
            <p>Everyone shares the same table. Use your left and right controls to move both flippers on that side; hold and release launch to use your shooter. The numbered marker shows who last controlled each ball.</p>
            <p>A flipper hit takes ownership. Features score for the ball's owner. In a match, a drain costs the defending corner points; an opponent can earn an attack bonus after a qualifying flipper hit. A returned ball is served by its new corner. Practice has no drain penalties.</p>
          </div>
          <p class="muted">The development build does not yet include the planned ramp routes, locks, or multiball.</p>
        </details>
        <p role="status" aria-live="polite" data-status></p>
        <div class="seat-grid" data-seats></div>
        <div class="lobby-lower">
          <fieldset>
            <legend>Simultaneous control check</legend>
            <p>Hold all left and right flipper controls together. If some do not register, remap keys or use gamepads; keyboards can drop simultaneous presses.</p>
            <p data-rollover role="status" aria-live="polite"></p>
          </fieldset>
          <fieldset>
            <legend>Practice</legend>
            <label>Corner <select data-practice-seat>${players.map((p) => `<option value="${p}" ${p === this.practiceSeat ? "selected" : ""}>Player ${p}</option>`).join("")}</select></label>
            <label>Base balls <select data-balls>${[1, 2, 3, 4].map((n) => `<option value="${n}" ${n === this.baseCount ? "selected" : ""}>${n}</option>`).join("")}</select></label>
            <button type="button" data-practice>Start practice</button>
          </fieldset>
        </div>
        <div class="lobby-footer">
          <button type="button" class="primary" data-start>Start four-player match</button>
          <button type="button" data-settings>Settings</button>
        </div>
      </section>`;
    this.root
      .querySelector<HTMLButtonElement>("[data-settings]")!
      .addEventListener("click", this.settings);
    const status = this.root.querySelector<HTMLElement>("[data-status]")!;
    this.root.querySelector<HTMLDetailsElement>("details")!.open = helpOpen;
    this.root.querySelector<HTMLElement>("summary")!.dataset.focusKey =
      "lobby-help";
    status.textContent = this.message;
    const container = this.root.querySelector<HTMLElement>("[data-seats]")!;
    for (const player of players) {
      const seat = document.createElement("fieldset");
      const launcherSide = player === 1 || player === 3 ? "right" : "left";
      const launcherX = launcherSide === "right" ? 116 : 4;
      seat.innerHTML = `
        <legend><span class="enamel" data-seat="${player}" aria-hidden="true"></span>Player ${player} ${SEAT_GLYPHS[player]} ${SEAT_NAMES[player]}</legend>
        <label>Device <select data-device><option value="">Choose device</option>${players.map((p) => `<option value="keyboard:${p}">Keyboard ${p}</option>`).join("")}${this.connectedPads.map((i) => `<option value="gamepad:${i}">Gamepad ${i + 1}</option>`).join("")}</select></label>
        <p class="seat-test">Test: <span data-check="left">Left</span> · <span data-check="right">Right</span> · <span data-check="launch">Launch</span></p>
        <p class="seat-progress muted" data-seat-progress></p>
        <svg class="control-diagram" viewBox="0 0 120 72" role="img" aria-label="Looking inward from your corner: left and right each move two flippers. The launcher is on your ${launcherSide}."><path class="control-outline" d="M 6 7 H 114 V 67 H 6 Z M 58 7 V 15"/><path class="control-flipper control-left-upper" data-diagram="left" d="M 12 22 L 41 16"/><path class="control-flipper control-right-upper" data-diagram="right" d="M 108 22 L 79 16"/><path class="control-flipper control-left-lower" data-diagram="left" d="M 12 50 L 48 57"/><path class="control-flipper control-right-lower" data-diagram="right" d="M 108 50 L 72 57"/><path class="control-launcher" data-diagram="launch" d="M ${launcherX} 56 V 34"/></svg>
        <button type="button" data-ready></button>`;
      const select = seat.querySelector<HTMLSelectElement>("[data-device]")!,
        current = this.assignments[player - 1];
      select.dataset.focusKey = `lobby-device-${player}`;
      select.value = current
        ? `${current.kind}:${current.kind === "keyboard" ? current.layout : current.index}`
        : "";
      select.addEventListener("change", () => {
        const [kind, raw] = select.value.split(":");
        const n = Number(raw);
        if (!kind) {
          this.message = "Select a device to ready this seat.";
          this.render();
          return;
        }
        const device: Device =
          kind === "keyboard"
            ? { kind: "keyboard", layout: n as PlayerId }
            : { kind: "gamepad", index: n };
        try {
          this.seats.assign(player, device);
          for (const assigned of [current, device])
            if (assigned?.kind === "gamepad") {
              this.padStates.delete(assigned.index);
              this.padHysteresis.delete(assigned.index);
            }
          this.assignments[player - 1] = device;
          this.tested[player - 1].clear();
          this.message = `Player ${player} assigned; test controls and ready.`;
        } catch {
          this.message = "That device is already assigned to another seat.";
        }
        this.render();
        this.root
          .querySelector<HTMLSelectElement>(
            `[data-player="${player}"] [data-device]`,
          )
          ?.focus();
      });
      const ready = seat.querySelector<HTMLButtonElement>("[data-ready]")!;
      ready.dataset.focusKey = `lobby-ready-${player}`;
      ready.textContent = this.seats.get(player).ready ? "Ready ✓" : "Ready";
      ready.disabled =
        this.seats.get(player).ready ||
        !current ||
        this.tested[player - 1].size < 3;
      ready.addEventListener("click", () => {
        this.seats.ready(player);
        this.message = `Player ${player} ready.`;
        this.render();
        this.root
          .querySelector<HTMLButtonElement>("[data-start]:not(:disabled)")
          ?.focus();
      });
      seat.dataset.player = String(player);
      seat.dataset.seatColor = String(player);
      container.append(seat);
    }
    this.root
      .querySelector<HTMLSelectElement>("[data-practice-seat]")!
      .addEventListener("change", (e) => {
        this.practiceSeat = Number(
          (e.target as HTMLSelectElement).value,
        ) as PlayerId;
      });
    this.root
      .querySelector<HTMLSelectElement>("[data-balls]")!
      .addEventListener("change", (e) => {
        this.baseCount = Number((e.target as HTMLSelectElement).value);
      });
    this.root
      .querySelector<HTMLButtonElement>("[data-practice]")!
      .addEventListener("click", () => {
        if (
          !this.assignments[this.practiceSeat - 1] ||
          !this.seats.get(this.practiceSeat).ready
        ) {
          this.message = "Assign, test and ready the practice seat.";
          this.render();
          return;
        }
        this.start({
          mode: "practice",
          seat: this.practiceSeat,
          baseCount: this.baseCount,
          devices: [...this.assignments],
        });
      });
    this.root
      .querySelector<HTMLButtonElement>("[data-quick-practice]")!
      .addEventListener("click", () => {
        if (!this.assignments[this.practiceSeat - 1]) {
          this.message = `Assign a device to player ${this.practiceSeat} first.`;
          this.render();
          return;
        }
        this.start({
          mode: "practice",
          seat: this.practiceSeat,
          baseCount: this.baseCount,
          devices: [...this.assignments],
        });
      });
    const start = this.root.querySelector<HTMLButtonElement>("[data-start]")!;
    start.dataset.focusKey = "lobby-start";
    this.root.querySelector<HTMLButtonElement>(
      "[data-practice]",
    )!.dataset.focusKey = "lobby-practice";
    this.root.querySelector<HTMLButtonElement>(
      "[data-settings]",
    )!.dataset.focusKey = "lobby-settings";
    this.root.querySelector<HTMLSelectElement>(
      "[data-practice-seat]",
    )!.dataset.focusKey = "lobby-practice-seat";
    this.root.querySelector<HTMLSelectElement>(
      "[data-balls]",
    )!.dataset.focusKey = "lobby-balls";
    start.disabled = !this.seats.allReady(players);
    start.addEventListener("click", () =>
      this.start({
        mode: "competitive",
        seat: 1,
        baseCount: 4,
        devices: [...this.assignments],
      }),
    );
    this.updateChecks();
    restoreFocus(
      this.root,
      focus,
      "[data-ready]:not(:disabled), [data-start]:not(:disabled), [data-device]",
    );
  }
  private updateChecks(): void {
    const heldFlippers: string[] = [];
    for (const player of players) {
      const device = this.assignments[player - 1];
      const section = this.root.querySelector<HTMLElement>(
        `[data-player="${player}"]`,
      );
      if (!section) continue;
      for (const action of ["left", "right", "launch"] as const) {
        const label = section.querySelector<HTMLElement>(
          `[data-check="${action}"]`,
        )!;
        const code =
          device?.kind === "keyboard"
            ? this.bindings[device.layout][action]
            : null;
        label.textContent = `${action}${code ? ` (${code.replace(/^Key/, "")})` : ""}`;
        const active = code
          ? this.pressed.has(code)
          : device?.kind === "gamepad"
            ? !!this.padStates.get(device.index)?.[action]
            : false;
        if (active) this.tested[player - 1].add(action);
        if (active && action !== "launch")
          heldFlippers.push(`P${player} ${action}`);
        label.classList.toggle("active", active);
        label.classList.toggle("tested", this.tested[player - 1].has(action));
        section
          .querySelectorAll<SVGElement>(`[data-diagram="${action}"]`)
          .forEach((part) => part.classList.toggle("active", active));
      }
      const ready = section.querySelector<HTMLButtonElement>("[data-ready]");
      if (ready && !this.seats.get(player).ready)
        ready.disabled = !device || this.tested[player - 1].size < 3;
      const progress = section.querySelector<HTMLElement>(
        "[data-seat-progress]",
      );
      if (progress) {
        const missing = (["left", "right", "launch"] as const).filter(
          (action) => !this.tested[player - 1].has(action),
        );
        progress.textContent = missing.length
          ? `Still to test: ${missing.join(", ")}`
          : "All controls tested";
      }
    }
    const rollover = this.root.querySelector<HTMLElement>("[data-rollover]");
    const status = `${heldFlippers.length} of 8 flipper controls held${heldFlippers.length ? `: ${heldFlippers.join(", ")}` : ""}.`;
    if (rollover && rollover.textContent !== status)
      rollover.textContent = status;
  }
}
