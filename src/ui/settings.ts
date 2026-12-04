import type { PlayerId } from "../core/scoring";
import { isReservedKey, type Actions } from "../input/bindings";
import { SEAT_GLYPHS } from "./brand";
import {
  defaultPreferences,
  savePreferences,
  type Preferences,
} from "../settings/preferences";

const players: PlayerId[] = [1, 2, 3, 4];
const actions: (keyof Actions)[] = ["left", "right", "launch"];
type SettingsTab = "audio" | "keyboard" | "gamepads";
const tabs: { id: SettingsTab; label: string }[] = [
  { id: "audio", label: "Audio & Display" },
  { id: "keyboard", label: "Keyboard" },
  { id: "gamepads", label: "Gamepads" },
];
const CAPTURING_CLASS = "capturing";

/**
 * Human keycap text for a KeyboardEvent.code, e.g. KeyQ -> Q, Space -> Space,
 * ArrowLeft -> Left arrow, Numpad1 -> Numpad 1, ShiftLeft -> Left shift.
 * Codes name physical keys, so this is a layout-independent label.
 */
function keyLabel(code: string): string {
  const words = (name: string) =>
    name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  const capitalized = (text: string) =>
    text.charAt(0).toUpperCase() + text.slice(1);

  const character = /^(?:Key|Digit)([A-Z0-9])$/.exec(code);
  if (character) return character[1];

  const numpad = /^Numpad(.+)$/.exec(code);
  if (numpad) return `Numpad ${words(numpad[1])}`;

  const arrow = /^Arrow(Up|Down|Left|Right)$/.exec(code);
  if (arrow) return `${arrow[1]} arrow`;

  const sided = /^(.+)(Left|Right)$/.exec(code);
  if (sided) return `${sided[2]} ${words(sided[1])}`;

  return capitalized(words(code));
}

/** Settings are presentation and input preferences; the running simulation never reads storage. */
export class SettingsView {
  private capturing: { player: PlayerId; action: keyof Actions } | null = null;
  private tab: SettingsTab = "audio";
  private cancelCapture(): void {
    if (!this.capturing) return;
    this.capturing = null;
    this.root
      .querySelector(`.${CAPTURING_CLASS}`)
      ?.classList.remove(CAPTURING_CLASS);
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
    this.root.innerHTML = `
      <section class="lobby settings" aria-labelledby="settings-title">
        <h1 id="settings-title">Settings</h1>
        <p role="status" data-status></p>
        <div class="settings-nav" role="tablist" aria-label="Settings categories">
          ${tabs.map((tab) => `<button type="button" role="tab" id="settings-tab-${tab.id}" aria-controls="settings-panel-${tab.id}" aria-selected="${this.tab === tab.id}" tabindex="${this.tab === tab.id ? "0" : "-1"}" data-settings-tab="${tab.id}" data-focus-key="settings-tab-${tab.id}">${tab.label}</button>`).join("")}
        </div>
        <section class="settings-panel" id="settings-panel-audio" role="tabpanel" aria-labelledby="settings-tab-audio" data-settings-panel="audio" ${this.tab === "audio" ? "" : "hidden"}>
          <fieldset>
            <legend>Audio and display</legend>
            <label>Master volume <input type="range" min="0" max="1" step="0.05" data-volume="master"></label>
            <label>Music volume (no track in this build) <input type="range" min="0" max="1" step="0.05" data-volume="music"></label>
            <label>Mechanical volume <input type="range" min="0" max="1" step="0.05" data-volume="mechanical"></label>
            <label><input type="checkbox" data-toggle="muted"> Mute</label>
            <label><input type="checkbox" data-toggle="reducedEffects"> Reduce flashes and trails</label>
            <label><input type="checkbox" data-toggle="vibration"> Gamepad vibration</label>
            <label>Quality <select data-quality><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
          </fieldset>
        </section>
        <section class="settings-panel" id="settings-panel-keyboard" role="tabpanel" aria-labelledby="settings-tab-keyboard" data-settings-panel="keyboard" ${this.tab === "keyboard" ? "" : "hidden"}>
          <fieldset>
            <legend>Keyboard mappings</legend>
            <p>Select an action and press a physical key. Escape cancels.</p>
            <div class="key-grid" data-bindings></div>
            <button type="button" data-reset>Reset mappings</button>
          </fieldset>
        </section>
        <section class="settings-panel" id="settings-panel-gamepads" role="tabpanel" aria-labelledby="settings-tab-gamepads" data-settings-panel="gamepads" ${this.tab === "gamepads" ? "" : "hidden"}>
          <fieldset>
            <legend>Gamepad mappings</legend>
            <p>Choose button numbers for each seat, then test them in the lobby. Each action can have an alternate button.</p>
            <div class="pad-grid" data-pad-bindings></div>
            <button type="button" data-reset-pads>Reset gamepad mappings</button>
          </fieldset>
        </section>
        <button type="button" data-done>Back to lobby</button>
      </section>`;
    this.root.querySelector<HTMLElement>("[data-status]")!.textContent = status;
    const settingsNav = this.root.querySelector<HTMLElement>(
      "[data-settings-tab]",
    )!.parentElement!;
    const selectTab = (tab: SettingsTab) => {
      const status =
        this.capturing ||
        this.root.querySelector<HTMLElement>("[data-status]")?.textContent ===
          "Remapping cancelled."
          ? "Remapping cancelled."
          : "";
      this.capturing = null;
      this.tab = tab;
      this.render(status);
      this.root
        .querySelector<HTMLButtonElement>(`[data-settings-tab="${tab}"]`)!
        .focus();
    };
    for (const tab of tabs)
      this.root
        .querySelector<HTMLButtonElement>(`[data-settings-tab="${tab.id}"]`)!
        .addEventListener("click", () => selectTab(tab.id));
    settingsNav.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
        return;
      event.preventDefault();
      const index = tabs.findIndex((tab) => tab.id === this.tab);
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? tabs.length - 1
            : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
              tabs.length;
      selectTab(tabs[next].id);
    });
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
      const row = document.createElement("p");
      row.dataset.seatColor = String(player);
      row.append(`Player ${player} ${SEAT_GLYPHS[player]}: `);
      for (const action of actions) {
        const button = document.createElement("button");
        button.type = "button";
        const code = this.preferences.keys[player][action];
        const label = keyLabel(code);
        const keycap = document.createElement("kbd");
        keycap.textContent = label;
        button.append(`${action}: `, keycap);
        // The accessible name contains the visible text (WCAG 2.5.3, label
        // in name) so speech users can say what they see; the raw code
        // follows in parentheses to tell apart keys that share a label.
        button.setAttribute(
          "aria-label",
          `Player ${player} ${action}: ${label}${label === code ? "" : ` (${code})`}`,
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
            .querySelector(`.${CAPTURING_CLASS}`)
            ?.classList.remove(CAPTURING_CLASS);
          button.classList.add(CAPTURING_CLASS);
          this.root.querySelector<HTMLElement>("[data-status]")!.textContent =
            `Press a key for player ${player} ${action}, or Escape to cancel.`;
        });
        row.append(button, " ");
      }
      bindings.append(row);
    }
    const padBindings = this.root.querySelector<HTMLElement>(
      "[data-pad-bindings]",
    )!;
    for (const player of players) {
      const group = document.createElement("fieldset");
      const legend = document.createElement("legend");
      legend.textContent = `Player ${player}`;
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
