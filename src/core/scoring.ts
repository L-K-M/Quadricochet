export type PlayerId = 1 | 2 | 3 | 4;
export type Feature =
  "pop" | "sling" | "spinner" | "target" | "bank" | "ramp" | "multiball";
export const RULES_VERSION = 1;
export const FEATURE_POINTS: Readonly<Record<Feature, number>> = Object.freeze({
  pop: 100,
  sling: 25,
  spinner: 100,
  target: 250,
  bank: 1000,
  ramp: 750,
  multiball: 1000,
});
export const DRAIN_POINTS = Object.freeze({ defender: -1000, attacker: 2000 });
/** Preliminary threshold tested against resting support and a slow rebound at 480 and 960 Hz. */
export const FLIPPER_IMPULSE_THRESHOLD = 0.0025;
export interface Attribution {
  controller: PlayerId | null;
  attackEligible: boolean;
}
export interface FlipperContact {
  player: PlayerId;
  impulse: number;
}

/** Apply contacts from one exact timestamp bucket, not from a whole tick. */
export function attributeContacts(
  previous: Attribution,
  contacts: readonly FlipperContact[],
  threshold = FLIPPER_IMPULSE_THRESHOLD,
): Attribution {
  if (!Number.isFinite(threshold) || threshold < 0)
    throw new RangeError("Invalid impulse threshold");
  const valid = contacts
    .filter((c) => Number.isFinite(c.impulse) && c.impulse > threshold)
    .slice()
    .sort((a, b) => b.impulse - a.impulse || a.player - b.player);
  return valid.length
    ? { controller: valid[0].player, attackEligible: true }
    : previous;
}
export function serve(player: PlayerId | null): Attribution {
  return { controller: player, attackEligible: false };
}

export interface LedgerEntry {
  readonly eventId: string;
  readonly reason: Feature | "drain" | "attack";
  readonly player: PlayerId;
  readonly points: number;
}
/** Callers must validate physical event eligibility and ordering before recording. */
export class ScoreLedger {
  private scores = [0, 0, 0, 0];
  private seen = new Set<string>();
  private entries: LedgerEntry[] = [];
  private frozen = false;
  constructor(private readonly practice = false) {}
  freeze(): void {
    this.frozen = true;
  }
  score(player: PlayerId): number {
    return this.scores[player - 1];
  }
  history(): readonly LedgerEntry[] {
    return this.entries.map((entry) => ({ ...entry }));
  }
  /** Entries recorded after the first `count`, so presentation can diff cheaply. */
  entriesSince(count: number): readonly LedgerEntry[] {
    if (!Number.isSafeInteger(count) || count < 0)
      throw new RangeError("Invalid ledger position");
    return this.entries.slice(count).map((entry) => ({ ...entry }));
  }
  replayState() {
    return {
      practice: this.practice,
      frozen: this.frozen,
      scores: [...this.scores],
      seen: [...this.seen].sort(),
      entries: this.entries.map((entry) => ({ ...entry })),
    };
  }
  private append(
    eventId: string,
    reason: LedgerEntry["reason"],
    player: PlayerId,
    points: number,
  ): void {
    this.entries.push({ eventId, reason, player, points });
    this.scores[player - 1] += points;
  }
  award(eventId: string, feature: Feature, player: PlayerId | null): boolean {
    if (this.frozen) return false;
    const key = `feature:${eventId}`;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    if (player !== null)
      this.append(eventId, feature, player, FEATURE_POINTS[feature]);
    return true;
  }
  drain(id: string, defending: PlayerId, attribution: Attribution): boolean {
    if (this.frozen) return false;
    const key = `drain:${id}`;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    if (!this.practice) {
      this.append(id, "drain", defending, DRAIN_POINTS.defender);
      if (
        attribution.attackEligible &&
        attribution.controller !== null &&
        attribution.controller !== defending
      )
        this.append(
          id,
          "attack",
          attribution.controller,
          DRAIN_POINTS.attacker,
        );
    }
    return true;
  }
}
