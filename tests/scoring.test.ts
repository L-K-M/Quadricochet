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
