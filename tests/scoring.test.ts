import { describe, expect, it } from "vitest";
import { attributeContacts, ScoreLedger, serve } from "../src/core/scoring";

describe("score attribution", () => {
  it("uses strongest qualifying contact and stable player tie break", () => {
    const initial = serve(4);
    expect(attributeContacts(initial, [{ player: 2, impulse: 0.001 }])).toEqual(
      initial,
    );
    expect(
      attributeContacts(initial, [
        { player: 3, impulse: 0.01 },
        { player: 1, impulse: 0.01 },
        { player: 2, impulse: 0.005 },
      ]),
    ).toEqual({ controller: 1, attackEligible: true });
  });
  it("does not reward untouched serves and applies each drain once", () => {
    const ledger = new ScoreLedger();
    ledger.drain("a", 2, serve(1));
    expect(ledger.score(1)).toBe(0);
    expect(ledger.score(2)).toBe(-1000);
    const touch = attributeContacts(serve(1), [{ player: 1, impulse: 0.02 }]);
    expect(ledger.drain("b", 2, touch)).toBe(true);
    expect(ledger.drain("b", 2, touch)).toBe(false);
    expect(
      ledger
        .history()
        .slice(-2)
        .map((e) => e.reason),
    ).toEqual(["drain", "attack"]);
    expect(ledger.score(1)).toBe(2000);
    expect(ledger.score(2)).toBe(-2000);
  });
  it("omits drain penalties in practice", () => {
    const ledger = new ScoreLedger(true);
    ledger.award("pop-1", "pop", 1);
    ledger.drain("a", 1, serve(1));
    expect(ledger.score(1)).toBe(100);
  });
});

describe("ledger diffs for presentation", () => {
  it("returns copies of the entries recorded after a position", () => {
    const ledger = new ScoreLedger();
    ledger.award("pop-a", "pop", 1);
    ledger.drain("ball-1", 2, { controller: 3, attackEligible: true });
    expect(ledger.entriesSince(0).map((entry) => entry.reason)).toEqual([
      "pop",
      "drain",
      "attack",
    ]);
    const tail = ledger.entriesSince(1);
    expect(tail).toEqual([
      { eventId: "ball-1", reason: "drain", player: 2, points: -1000 },
      { eventId: "ball-1", reason: "attack", player: 3, points: 2000 },
    ]);
    (tail[0] as { points: number }).points = 0;
    expect(ledger.history()[1].points).toBe(-1000);
    expect(ledger.entriesSince(3)).toEqual([]);
    expect(() => ledger.entriesSince(-1)).toThrow(RangeError);
    expect(() => ledger.entriesSince(0.5)).toThrow(RangeError);
  });
});
