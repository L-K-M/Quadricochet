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

/** Reels on each score window; longer scores add reels on the left. */
export const SCORE_REELS = 5;

/**
 * Markup for `text` as score-reel drums, one per digit, the way an
 * electromechanical backbox shows a score. Blank reels pad the number to
 * `minReels` and read 0 like a real reel bank, but carry the zero in CSS
 * only, so the element's text and accessible name stay the plain number. A
 * leading minus sign stays in front of the padding; other non-digits (the
 * clock colon) become separators between reels.
 */
export function reelMarkup(text: string, minReels = 0): string {
  const sign = text.startsWith("-") ? "-" : "";
  const body = text.slice(sign.length);
  const digits = [...body].filter((char) => char >= "0" && char <= "9").length;
  const parts: string[] = sign ? [`<span class="reel-gap">-</span>`] : [];
  for (let i = digits; i < minReels; i++)
    parts.push('<span class="reel blank" aria-hidden="true"></span>');
  for (const char of body)
    parts.push(
      char >= "0" && char <= "9"
        ? `<span class="reel">${char}</span>`
        : `<span class="reel-gap">${char}</span>`,
    );
  return parts.join("");
}

/** Writes `text` into `cell` as score reels; see reelMarkup. */
export function writeReels(
  cell: HTMLElement,
  text: string,
  minReels = 0,
): void {
  cell.innerHTML = reelMarkup(text, minReels);
}

function scorePlate(player: PlayerId, side: "left" | "right"): string {
  return `<div class="score-plate score-window" data-seat-color="${player}" data-side="${side}"><span class="enamel" data-seat="${player}" aria-hidden="true"></span><span class="plate-text"><span class="plate-label">${SEAT_GLYPHS[player]} Player ${player} <span class="plate-name">${SEAT_NAMES[player]}</span></span><span class="plate-score reels" data-score="${player}">0</span></span></div>`;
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
  const clock = `<div class="hud-clock score-window"><span class="plate-label">${clockLabel}</span><span class="plate-score reels" data-clock>0:00</span></div>`;
  return {
    top: `${railSide(TOP_RAIL[0], "left", shown)}${clock}${railSide(TOP_RAIL[1], "right", shown)}`,
    bottom: `${railSide(BOTTOM_RAIL[0], "left", shown)}${actions}${railSide(BOTTOM_RAIL[1], "right", shown)}`,
  };
}
