import type { PlayerId } from "../core/scoring";
import { SEAT_GLYPHS, SEAT_NAMES } from "./brand";

/** Seats on each cabinet rail, left to right, matching the table corners. */
const TOP_RAIL: readonly PlayerId[] = [1, 2];
const BOTTOM_RAIL: readonly PlayerId[] = [4, 3];

export enum HudMode {
  /** Four score plates and the remaining match time. */
  Competitive = "competitive",
  /** The practising seat's plate and the elapsed time. */
  Practice = "practice",
}

/** Formats whole seconds as m:ss, the way a cabinet clock reads. */
export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function scorePlate(player: PlayerId, side: "left" | "right"): string {
  return `<div class="score-plate steel-plate" data-seat-color="${player}" data-side="${side}"><span class="enamel" data-seat="${player}" aria-hidden="true"></span><span class="plate-text"><span class="plate-label">${SEAT_GLYPHS[player]} Player ${player} <span class="plate-name">${SEAT_NAMES[player]}</span></span><span class="plate-score" data-score="${player}">0</span></span></div>`;
}

function railSide(
  player: PlayerId,
  side: "left" | "right",
  shown: (player: PlayerId) => boolean,
): string {
  return shown(player)
    ? scorePlate(player, side)
    : `<div class="score-plate-empty"></div>`;
}

/**
 * Static rail markup. The view writes only the score and clock text each
 * time they change, so the plates are never rebuilt during play.
 */
export function hudRails(
  mode: HudMode,
  practiceSeat: PlayerId,
  actions: string,
): { top: string; bottom: string } {
  const shown = (player: PlayerId) =>
    mode === HudMode.Competitive || player === practiceSeat;
  const clockLabel = mode === HudMode.Practice ? "Practice" : "Time";
  const clock = `<div class="hud-clock steel-plate"><span class="plate-label">${clockLabel}</span><span class="plate-score" data-clock>0:00</span></div>`;
  return {
    top: `${railSide(TOP_RAIL[0], "left", shown)}${clock}${railSide(TOP_RAIL[1], "right", shown)}`,
    bottom: `${railSide(BOTTOM_RAIL[0], "left", shown)}${actions}${railSide(BOTTOM_RAIL[1], "right", shown)}`,
  };
}
