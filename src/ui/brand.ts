import type { PlayerId } from "../core/scoring";

/** Seat glyphs in seat order; color is never the only identity cue. */
export const SEAT_GLYPHS: Record<PlayerId, string> = {
  1: "▲",
  2: "■",
  3: "◆",
  4: "●",
};
export const SEAT_NAMES: Record<PlayerId, string> = {
  1: "Amber",
  2: "Cyan",
  3: "Magenta",
  4: "Green",
};

/** Decorative app mark: four seat glyphs around a steel ball. */
export const BRAND_MARK = `<svg class="brand-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><defs><radialGradient id="qb-ball" cx="0.38" cy="0.34" r="0.7"><stop offset="0" stop-color="#ffffff"/><stop offset="0.45" stop-color="#b9c3cc"/><stop offset="1" stop-color="#4b5560"/></radialGradient><linearGradient id="qb-tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#262d38"/><stop offset="1" stop-color="#11151b"/></linearGradient></defs><rect x="1.5" y="1.5" width="45" height="45" rx="12" fill="url(#qb-tile)" stroke="rgb(255 255 255 / 0.16)"/><path d="M12 12 L36 36 M36 12 L12 36" stroke="#e8c375" stroke-opacity="0.45" stroke-width="1.2"/><path d="M8 15.5 L12 8.5 L16 15.5 Z" fill="#e8aa43"/><rect x="32.5" y="8.5" width="7" height="7" rx="1" fill="#49c8dc"/><path d="M36 32 L40 36 L36 40 L32 36 Z" fill="#e15ca3"/><circle cx="12" cy="36" r="3.6" fill="#74cb81"/><circle cx="24" cy="24" r="6.2" fill="url(#qb-ball)"/></svg>`;

function glyphPath(player: PlayerId): string {
  switch (player) {
    case 1:
      return '<path class="map-glyph" d="M0 -7 L7 5 L-7 5 Z"/>';
    case 2:
      return '<rect class="map-glyph" x="-5.5" y="-5.5" width="11" height="11" rx="1.5"/>';
    case 3:
      return '<path class="map-glyph" d="M0 -7.5 L7.5 0 L0 7.5 L-7.5 0 Z"/>';
    case 4:
      return '<circle class="map-glyph" r="6"/>';
  }
}

/**
 * A miniature of the shared machine for the lobby. Each corner group carries
 * data-map-seat so the lobby can mark tested and ready seats.
 */
export function tableMap(): string {
  const corners: [PlayerId, number, number][] = [
    [1, 46, 44],
    [2, 274, 44],
    [3, 274, 136],
    [4, 46, 136],
  ];
  const seats = corners
    .map(([player, x, y]) => {
      const inward = x < 160 ? 1 : -1;
      const down = y < 90 ? 1 : -1;
      // Two short flipper strokes angled toward the center of the table.
      const flippers = `<path class="map-flipper" d="M ${18 * inward} ${6 * down} l ${16 * inward} ${9 * down} M ${6 * inward} ${18 * down} l ${9 * inward} ${16 * down}"/>`;
      return `<g class="map-seat" data-map-seat="${player}" data-seat-color="${player}" transform="translate(${x} ${y})"><circle class="map-glow" r="24"/>${flippers}${glyphPath(player)}<text class="map-label" x="0" y="${down > 0 ? -14 : 22}" text-anchor="middle">P${player}</text></g>`;
    })
    .join("");
  return `<svg class="table-map-art" viewBox="0 0 320 180" aria-hidden="true" focusable="false"><defs><linearGradient id="qm-felt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d232c"/><stop offset="1" stop-color="#11151b"/></linearGradient><radialGradient id="qm-crown" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#e8c375" stop-opacity="0.16"/><stop offset="1" stop-color="#e8c375" stop-opacity="0"/></radialGradient></defs><rect x="4" y="4" width="312" height="172" rx="30" fill="url(#qm-felt)" stroke="rgb(255 255 255 / 0.16)"/><ellipse cx="160" cy="90" rx="70" ry="52" fill="url(#qm-crown)"/><circle cx="160" cy="90" r="26" fill="none" stroke="#e8c375" stroke-opacity="0.4"/><path d="M160 14 V166 M30 90 H290" stroke="#e8c375" stroke-opacity="0.18"/><path d="M58 18 Q160 90 58 162 M262 18 Q160 90 262 162" fill="none" stroke="#e8c375" stroke-opacity="0.22"/>${seats}</svg>`;
}
