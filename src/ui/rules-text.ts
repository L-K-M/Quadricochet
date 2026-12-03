import { DRAIN_POINTS } from "../core/scoring";

const points = (value: number) => Math.abs(value).toLocaleString("en-US");

/**
 * The rules summary shown in the lobby's "How to play" and the pause help,
 * kept in one place so the two cannot drift apart. Point values come from
 * the scoring rules rather than being restated.
 */
export const RULES_PARAGRAPHS: readonly string[] = [
  "Everyone shares the same table. Use your left and right controls to move both flippers on that side; hold and release launch to use your shooter. The numbered marker shows who last controlled each ball.",
  `A flipper hit takes ownership. Features score for the ball's owner. In a match, a drain costs the defending corner ${points(DRAIN_POINTS.defender)} points; an opponent can earn a ${points(DRAIN_POINTS.attacker)}-point attack bonus after a qualifying flipper hit. A returned ball is served by its new corner. Practice has no drain penalties.`,
];

export const DEVELOPMENT_SCOPE_NOTE =
  "The development build does not yet include the planned ramp routes, locks, or multiball.";
