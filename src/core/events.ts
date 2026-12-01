/** The order is part of the replay and rules contract, not callback order. */
export type EventPriority =
  "flipper" | "drain" | "timer" | "score" | "admission";

export interface EventOrderKey {
  tick: number;
  microstep: number;
  /** Quantized integer crossing fraction; the scale is fixed for a replay format. */
  hitFraction: number;
  priority: EventPriority;
  featureId: string;
  ballId: string;
  sequence: number;
}

export const HIT_FRACTION_SCALE = 1_000_000;
const priorities: Record<EventPriority, number> = {
  flipper: 0,
  drain: 1,
  timer: 2,
  score: 3,
  admission: 4,
};
const compareId = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;

export function quantizeHitFraction(fraction: number): number {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) {
    throw new RangeError(
      "Hit fraction must be finite and between zero and one",
    );
  }
  return Math.round(fraction * HIT_FRACTION_SCALE);
}

export function compareEventOrder(a: EventOrderKey, b: EventOrderKey): number {
  return (
    a.tick - b.tick ||
    a.microstep - b.microstep ||
    a.hitFraction - b.hitFraction ||
    priorities[a.priority] - priorities[b.priority] ||
    compareId(a.featureId, b.featureId) ||
    compareId(a.ballId, b.ballId) ||
    a.sequence - b.sequence
  );
}
