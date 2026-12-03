import type { Feature, LedgerEntry, PlayerId } from "../core/scoring";

/** Tallies PLAN 6.2 requires on every results screen. */
const ALWAYS_SHOWN = [
  ["drain", "drains"],
  ["attack", "attacks"],
] as const;

/**
 * Ramp and multiball tallies are shown once a player has scored one. The
 * current table cannot award them yet, so a permanent "0" would suggest a
 * feature the machine does not have (ANALYSIS.md B20).
 */
const SHOWN_WHEN_SCORED = [
  ["ramp", "ramps"],
  ["multiball", "multiballs"],
] as const;

/** Playfield features the current table can award, in playfield order. */
const TABLE_FEATURES = [
  ["pop", "pop bumpers"],
  ["sling", "slingshots"],
  ["spinner", "spinners"],
  ["target", "targets"],
  ["bank", "banks"],
] as const satisfies readonly (readonly [Feature, string])[];

export interface ResultRow {
  readonly player: PlayerId;
  readonly score: number;
  /** Standard competition rank: tied scores share a rank. */
  readonly rank: number;
  readonly winner: boolean;
  /** For example "drains 1 · attacks 2". */
  readonly tallies: string;
  /** Feature hits the player scored, for example "pop bumpers 12 · targets 3". */
  readonly features: string;
  /** Where the points came from; the three parts sum to the score. */
  readonly breakdown: string;
}

function signed(points: number): string {
  const magnitude = Math.abs(points).toLocaleString("en-US");
  if (points > 0) return `+${magnitude}`;
  if (points < 0) return `−${magnitude}`;
  return "0";
}

/** Final ranking, highest score first; ties keep seat order. */
export function resultRows(
  players: readonly PlayerId[],
  score: (player: PlayerId) => number,
  history: readonly LedgerEntry[],
): ResultRow[] {
  const ranked = players
    .map((player) => ({ player, score: score(player) }))
    .sort((a, b) => b.score - a.score || a.player - b.player);

  return ranked.map(({ player, score }) => {
    const own = history.filter((entry) => entry.player === player);
    const count = (reason: LedgerEntry["reason"]) =>
      own.filter((entry) => entry.reason === reason).length;
    const points = (reasons: (reason: LedgerEntry["reason"]) => boolean) =>
      own
        .filter((entry) => reasons(entry.reason))
        .reduce((sum, entry) => sum + entry.points, 0);

    const tallies = [
      ...ALWAYS_SHOWN.map(([reason, label]) => `${label} ${count(reason)}`),
      ...SHOWN_WHEN_SCORED.filter(([reason]) => count(reason) > 0).map(
        ([reason, label]) => `${label} ${count(reason)}`,
      ),
    ].join(" · ");
    const features = TABLE_FEATURES.filter(([reason]) => count(reason) > 0)
      .map(([reason, label]) => `${label} ${count(reason)}`)
      .join(" · ");
    const breakdown = [
      `features ${signed(points((reason) => reason !== "drain" && reason !== "attack"))}`,
      `attacks ${signed(points((reason) => reason === "attack"))}`,
      `drains ${signed(points((reason) => reason === "drain"))}`,
    ].join(" · ");

    return {
      player,
      score,
      rank: ranked.findIndex((other) => other.score === score) + 1,
      winner: score === ranked[0].score,
      tallies,
      features: features || "no feature hits",
      breakdown,
    };
  });
}
