import type { PlayerId } from "../core/scoring";

/**
 * Canonical seat identities from PLAN.md. Color is never the only cue, so
 * every seat also carries a glyph and name. Seat colors live in style.css as
 * --p1..--p4 and are selected per element with data-seat-color.
 */
export const SEAT_GLYPHS: Readonly<Record<PlayerId, string>> = {
  1: "▲",
  2: "■",
  3: "◆",
  4: "●",
};

export const SEAT_NAMES: Readonly<Record<PlayerId, string>> = {
  1: "Amber",
  2: "Cyan",
  3: "Magenta",
  4: "Green",
};
