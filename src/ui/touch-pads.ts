import type { PlayerId } from "../core/scoring";
import type { Actions } from "../input/bindings";

type Action = keyof Actions;
type Column = "left" | "right";

const ACTIONS: readonly Action[] = ["left", "right", "launch"];
const LABELS: Readonly<Record<Action, string>> = {
  left: "◀ Left",
  right: "Right ▶",
  launch: "Launch",
};

/** Screen side and half of each seat's corner, matching the launch meters. */
const CORNERS: Readonly<Record<PlayerId, { column: Column; top: boolean }>> = {
  1: { column: "left", top: true },
  2: { column: "right", top: true },
  3: { column: "right", top: false },
  4: { column: "left", top: false },
};

/**
 * How the buttons are arranged. With one touch seat the screen is a handheld
 * controller: left flipper under the left thumb, right flipper and launch
 * under the right. With several, each seat gets a cluster on its own side of
 * the table so players around a tablet reach their own corner.
 */
export enum TouchLayout {
  Handheld = "handheld",
  Corners = "corners",
}

export type TouchChange = (
  player: PlayerId,
  actions: Actions,
  previous: Actions,
  time: number,
) => void;

/**
 * On-screen flipper and launch buttons for touch seats, placed in columns
 * beside the playfield so fingers never cover the table. Each button counts
 * the pointers on it, so multi-touch, sliding off and cancelled touches all
 * release cleanly. The owner turns changes into recorded input commands.
 */
export class TouchPads {
  readonly layout: TouchLayout;
  private readonly columns: HTMLElement[] = [];
  /** Pointer ids on each button, keyed "player:action". */
  private readonly pointers = new Map<string, Set<number>>();
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly states = new Map<PlayerId, Actions>();
  private readonly onBlur = (): void => this.releaseAll(performance.now());

  constructor(
    shell: HTMLElement,
    readonly seats: readonly PlayerId[],
    private readonly onChange: TouchChange,
  ) {
    this.layout =
      seats.length === 1 ? TouchLayout.Handheld : TouchLayout.Corners;
    for (const column of ["left", "right"] as const) {
      const element = document.createElement("div");
      element.className = "touch-pad";
      element.dataset.touchColumn = column;
      element.dataset.touchLayout = this.layout;
      element.addEventListener("contextmenu", (event) =>
        event.preventDefault(),
      );
      this.columns.push(element);
    }
    for (const player of seats) {
      this.states.set(player, { left: false, right: false, launch: false });
      if (this.layout === TouchLayout.Handheld) {
        this.columns[0].append(this.button(player, "left"));
        this.columns[1].append(
          this.button(player, "right"),
          this.button(player, "launch"),
        );
        continue;
      }
      const corner = CORNERS[player];
      const cluster = document.createElement("div");
      cluster.className = "touch-cluster";
      cluster.dataset.seatColor = String(player);
      cluster.dataset.touchTop = String(corner.top);
      cluster.append(...ACTIONS.map((action) => this.button(player, action)));
      this.columns[corner.column === "left" ? 0 : 1].append(cluster);
    }
    shell.prepend(this.columns[0]);
    shell.append(this.columns[1]);
    window.addEventListener("blur", this.onBlur);
  }

  /** Buttons the seat currently holds. */
  actions(player: PlayerId): Actions {
    const state = this.states.get(player);
    return state ? { ...state } : { left: false, right: false, launch: false };
  }

  /** Lift every finger, e.g. when the window loses focus. */
  releaseAll(time: number): void {
    for (const set of this.pointers.values()) set.clear();
    for (const player of this.seats) this.emit(player, time);
  }

  dispose(): void {
    window.removeEventListener("blur", this.onBlur);
    for (const column of this.columns) column.remove();
    this.pointers.clear();
  }

  private button(player: PlayerId, action: Action): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `touch-button touch-${action}`;
    button.dataset.seatColor = String(player);
    button.dataset.touchPlayer = String(player);
    button.dataset.touchAction = action;
    // Pointer-only controls: keyboard focus stays on the cabinet buttons.
    button.tabIndex = -1;
    button.setAttribute(
      "aria-label",
      `Player ${player} ${action === "launch" ? "launch" : `${action} flipper`}`,
    );
    button.textContent = LABELS[action];
    const key = `${player}:${action}`;
    const held = new Set<number>();
    this.pointers.set(key, held);
    this.buttons.set(key, button);
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      // Capture keeps the release on this button even if the finger slides.
      // It is best effort: a pointer the browser no longer tracks cannot be
      // captured, and its release still arrives as pointerup or cancel.
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        /* Not capturable; pointerup and pointercancel still release it. */
      }
      held.add(event.pointerId);
      this.emit(player, event.timeStamp);
    });
    const release = (event: PointerEvent): void => {
      if (!held.delete(event.pointerId)) return;
      this.emit(player, event.timeStamp);
    };
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
    return button;
  }

  private emit(player: PlayerId, time: number): void {
    const pressed = (action: Action): boolean =>
      (this.pointers.get(`${player}:${action}`)?.size ?? 0) > 0;
    const next: Actions = {
      left: pressed("left"),
      right: pressed("right"),
      launch: pressed("launch"),
    };
    const previous = this.states.get(player)!;
    for (const action of ACTIONS)
      this.buttons
        .get(`${player}:${action}`)
        ?.classList.toggle("active", next[action]);
    if (ACTIONS.every((action) => previous[action] === next[action])) return;
    this.states.set(player, next);
    this.onChange(player, { ...next }, { ...previous }, time);
  }
}
