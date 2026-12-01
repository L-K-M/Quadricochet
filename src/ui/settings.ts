import type { PlayerId } from "../core/scoring";
import { SEAT_GLYPHS } from "./brand";
import { isReservedKey, type Actions } from "../input/bindings";
import {
  defaultPreferences,
  savePreferences,
  type Preferences,
} from "../settings/preferences";

const players: PlayerId[] = [1, 2, 3, 4];
const actions: (keyof Actions)[] = ["left", "right", "launch"];

/** Short keycap text for a KeyboardEvent.code, e.g. KeyQ → Q, ArrowLeft → ←. */
function keyLabel(code: string): string {
  const arrows: Record<string, string> = {
    ArrowLeft: "←",
    ArrowRight: "→",
    ArrowUp: "↑",
    ArrowDown: "↓",
  };
  return (
    arrows[code] ??
    code
      .replace(/^Key/, "")
      .replace(/^Digit/, "")
      .replace(/^Numpad/, "Num ")
      .replace(/(Left|Right)$/, " $1")
  );
}

/** Settings are presentation and input preferences; the running simulation never reads storage. */
export class SettingsView {
  private capturing: { player: PlayerId; action: keyof Actions } | null = null;
  private cancelCapture(): void {
    if (!this.capturing) return;
    this.capturing = null;
    this.root
      .querySelector(".binding.capturing")
      ?.classList.remove("capturing");
    const status = this.root.querySelector<HTMLElement>("[data-status]");
    if (status) status.textContent = "Remapping cancelled.";
  }
  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.capturing) return;
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>("[data-binding-player]")
        : null;
    if (
      button?.dataset.bindingPlayer !== String(this.capturing.player) ||
      button.dataset.bindingAction !== this.capturing.action
    )
      this.cancelCapture();
  };
  private readonly onKey = (event: KeyboardEvent): void => {
    if (!this.capturing) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (event.code === "Escape") {
      const previous = this.capturing;
      this.capturing = null;
      this.render("Remapping cancelled.", previous);
      return;
    }
    if (!/^[A-Za-z][A-Za-z0-9]{1,31}$/.test(event.code)) return;
    if (isReservedKey(event.code)) {
      this.root.querySelector<HTMLElement>("[data-status]")!.textContent =
        "That key is reserved for menu navigation. Press another key or Escape to cancel.";
      return;
    }
    const { player, action } = this.capturing;
    const inUse = players.some((p) =>
      actions.some(
        (a) =>
          (p !== player || a !== action) &&
          this.preferences.keys[p][a] === event.code,
      ),
    );
    if (inUse) {
      this.root.querySelector<HTMLElement>("[data-status]")!.textContent =
        "That key is already assigned. Press another key or Escape to cancel.";
      return;
    }
    this.preferences.keys[player][action] = event.code;
    this.capturing = null;
    const saved = this.persist();
    this.render(
      saved
        ? `Player ${player} ${action} mapped to ${event.code}.`
        : "Mapping changed for this session, but settings could not be saved.",
      { player, action },
    );
  };
  constructor(
    private readonly root: HTMLElement,
    private readonly preferences: Preferences,
    private readonly done: () => void,
  ) {
    window.addEventListener("keydown", this.onKey, true);
    this.root.addEventListener("pointerdown", this.onPointerDown, true);
    this.render();
  }
  private persist(): boolean {
    try {
      const saved = savePreferences(window.localStorage, this.preferences);
      if (!saved)
        this.root.querySelector<HTMLElement>("[data-status]")!.textContent =
          "Settings could not be saved; changes apply for this session.";
      return saved;
    } catch {
      this.root.querySelector<HTMLElement>("[data-status]")!.textContent =
        "Settings could not be saved; changes apply for this session.";
      return false;
    }
  }
  private render(
    status = "",
    restore?:
      { player: PlayerId; action: keyof Actions } | "reset" | "reset-pads",
  ): void {
    this.root.innerHTML = `<section class="lobby settings" aria-labelledby="settings-title"><header class="settings-header"><button type="button" class="quiet back" data-done><span aria-hidden="true">‹</span> Back to lobby</button><h1 id="settings-title">Settings</h1></header><p class="settings-status" role="status" data-status></p><div class="settings-columns"><fieldset class="settings-group"><legend>Audio and display</legend><div class="settings-rows"><label class="settings-row"><span>Master volume</span> <input type="range" min="0" max="1" step="0.05" data-volume="master"></label><label class="settings-row"><span>Music volume (no track in this build)</span> <input type="range" min="0" max="1" step="0.05" data-volume="music"></label><label class="settings-row"><span>Mechanical volume</span> <input type="range" min="0" max="1" step="0.05" data-volume="mechanical"></label><label class="settings-row"><span>Mute</span> <input type="checkbox" data-toggle="muted"></label><label class="settings-row"><span>Reduce flashes and trails</span> <input type="checkbox" data-toggle="reducedEffects"></label><label class="settings-row"><span>Gamepad vibration</span> <input type="checkbox" data-toggle="vibration"></label><label class="settings-row"><span>Quality</span> <select data-quality><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label></div></fieldset><fieldset class="settings-group"><legend>Keyboard mappings</legend><p class="hint">Select an action and press a physical key. Escape cancels.</p><div class="binding-table" data-bindings></div><button type="button" data-reset>Reset mappings</button></fieldset></div><fieldset class="settings-group"><legend>Gamepad mappings</legend><p class="hint">Choose button numbers for each seat, then test them in the lobby. Each action can have an alternate button.</p><div class="pad-grid" data-pad-bindings></div><button type="button" data-reset-pads>Reset gamepad mappings</button></fieldset></section>`;
    this.root.querySelector<HTMLElement>("[data-status]")!.textContent = status;
    for (const name of ["master", "music", "mechanical"] as const) {
      const input = this.root.querySelector<HTMLInputElement>(
        `[data-volume="${name}"]`,
      )!;
      input.value = String(this.preferences[name]);
      input.addEventListener("input", () => {
        this.preferences[name] = Number(input.value);
        this.persist();
      });
    }
    for (const name of ["muted", "reducedEffects", "vibration"] as const) {
      const input = this.root.querySelector<HTMLInputElement>(
        `[data-toggle="${name}"]`,
      )!;
      input.checked = this.preferences[name];
      input.addEventListener("change", () => {
        this.preferences[name] = input.checked;
        this.persist();
      });
    }
    const quality =
      this.root.querySelector<HTMLSelectElement>("[data-quality]")!;
    quality.value = this.preferences.quality;
    quality.addEventListener("change", () => {
      this.preferences.quality = quality.value as Preferences["quality"];
      this.persist();
    });
    const bindings = this.root.querySelector<HTMLElement>("[data-bindings]")!;
    for (const player of players) {
      const row = document.createElement("div");
      row.className = "binding-row";
      row.dataset.seatColor = String(player);
      const seat = document.createElement("span");
      seat.className = "binding-seat";
      seat.textContent = `${SEAT_GLYPHS[player]} Player ${player}`;
      row.append(seat);
      for (const action of actions) {
        const button = document.createElement("button");
        button.type = "button";
        const actionName = document.createElement("span");
        actionName.className = "binding-action";
        actionName.textContent = action;
        const key = document.createElement("kbd");
        key.textContent = keyLabel(this.preferences.keys[player][action]);
        button.className = "binding";
        button.append(actionName, key);
        button.setAttribute(
          "aria-label",
          `Player ${player} ${action}: ${this.preferences.keys[player][action]}`,
        );
        button.dataset.bindingPlayer = String(player);
        button.dataset.bindingAction = action;
        button.addEventListener("blur", () => {
          if (
            this.capturing?.player === player &&
            this.capturing.action === action
          )
            this.cancelCapture();
        });
        button.addEventListener("click", () => {
          // Pointer activation does not focus buttons in every browser, and
          // assistive technology may invoke click directly. Capture must own
          // focus so that leaving the button reliably cancels it.
          button.focus();
          this.capturing = { player, action };
          this.root
            .querySelector(".binding.capturing")
            ?.classList.remove("capturing");
          button.classList.add("capturing");
          this.root.querySelector<HTMLElement>("[data-status]")!.textContent =
            `Press a key for player ${player} ${action}, or Escape to cancel.`;
        });
        row.append(button);
      }
      bindings.append(row);
    }
    const padBindings = this.root.querySelector<HTMLElement>(
      "[data-pad-bindings]",
    )!;
    for (const player of players) {
      const group = document.createElement("fieldset");
      group.className = "pad-seat";
      group.dataset.seatColor = String(player);
      const legend = document.createElement("legend");
      legend.textContent = `${SEAT_GLYPHS[player]} Player ${player}`;
      group.append(legend);
      for (const action of actions)
        for (const slot of [0, 1] as const) {
          const label = document.createElement("label");
          label.textContent = `${action} ${slot ? "alternate" : "primary"} `;
          const select = document.createElement("select");
          select.setAttribute(
            "aria-label",
            `Player ${player} ${action} ${slot ? "alternate" : "primary"}`,
          );
          if (slot) select.add(new Option("None", ""));
          for (let index = 0; index < 32; index++)
            if (index !== 9)
              select.add(new Option(`Button ${index}`, String(index)));
          const assigned = this.preferences.gamepads[player][action];
          select.value =
            assigned[slot] === undefined ? "" : String(assigned[slot]);
          select.addEventListener("change", () => {
            const old = this.preferences.gamepads[player][action];
            const candidate = [...old];
            if (slot === 1 && select.value === "") candidate.splice(1, 1);
            else candidate[slot] = Number(select.value);
            const all = actions.flatMap((name) =>
              name === action
                ? candidate
                : this.preferences.gamepads[player][name],
            );
            if (new Set(all).size !== all.length) {
              select.value = old[slot] === undefined ? "" : String(old[slot]);
              this.root.querySelector<HTMLElement>(
                "[data-status]",
              )!.textContent = "That button is already assigned in this seat.";
              return;
            }
            this.preferences.gamepads[player][action] = candidate;
            const saved = this.persist();
            this.root.querySelector<HTMLElement>("[data-status]")!.textContent =
              saved
                ? `Player ${player} ${action} gamepad mapping updated.`
                : "Mapping changed for this session, but settings could not be saved.";
          });
          label.append(select);
          group.append(label);
        }
      padBindings.append(group);
    }
    this.root
      .querySelector<HTMLButtonElement>("[data-reset-pads]")!
      .addEventListener("click", () => {
        this.capturing = null;
        this.preferences.gamepads = defaultPreferences().gamepads;
        const saved = this.persist();
        this.render(
          saved
            ? "Default gamepad mappings restored."
            : "Defaults apply for this session, but settings could not be saved.",
          "reset-pads",
        );
      });
    this.root
      .querySelector<HTMLButtonElement>("[data-reset]")!
      .addEventListener("click", () => {
        this.preferences.keys = defaultPreferences().keys;
        this.capturing = null;
        const saved = this.persist();
        this.render(
          saved
            ? "Default mappings restored."
            : "Defaults apply for this session, but settings could not be saved.",
          "reset",
        );
      });
    this.root
      .querySelector<HTMLButtonElement>("[data-done]")!
      .addEventListener("click", () => {
        this.cancelCapture();
        window.removeEventListener("keydown", this.onKey, true);
        this.root.removeEventListener("pointerdown", this.onPointerDown, true);
        this.done();
      });
    if (typeof restore === "string")
      this.root.querySelector<HTMLButtonElement>(`[data-${restore}]`)?.focus();
    else if (restore)
      this.root
        .querySelector<HTMLButtonElement>(
          `[data-binding-player="${restore.player}"][data-binding-action="${restore.action}"]`,
        )
        ?.focus();
  }
}
