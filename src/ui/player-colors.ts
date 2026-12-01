import type { PlayerId } from "../core/scoring";

export const PLAYER_GLYPHS = ["▲", "■", "◆", "●"] as const;
export const PLAYER_NAMES = ["Amber", "Cyan", "Magenta", "Green"] as const;

export function playerClass(player: PlayerId): string {
  return `player-${player}`;
}

export function playerIdentity(player: PlayerId): string {
  return `${PLAYER_GLYPHS[player - 1]} ${PLAYER_NAMES[player - 1]}`;
}
