import { describe, expect, it } from "vitest";
import { SessionRules } from "../src/core/session-rules";
import { MATCH_TICKS } from "../src/core/clock";
describe("session drain transaction", () => {
  it("preserves a retried token's queue age and attribution", () => {
    const rules = new SessionRules();
    const attribution = { controller: 3 as const, attackEligible: true };
    rules.shooters.enqueue({
      ballId: "base-1",
      seat: 1,
      readyTick: 10,
      reason: "recovery",
      attribution,
    });
    rules.shooters.enqueue({
      ballId: "base-2",
      seat: 1,
      readyTick: 10,
      reason: "recovery",
      attribution,
    });
    rules.shooters.reserveHead(1, "base-1");
    rules.recoverTrough("base-1", 1, 30);
    expect(
      rules.shooters.queued(1).map((s) => [s.ballId, s.readyTick]),
    ).toEqual([
      ["base-1", 10],
      ["base-2", 10],
    ]);
    expect(rules.shooters.next(1)).toMatchObject({
      reason: "recovery",
      attribution,
    });
    expect(rules.shooters.load(1, 30, true)?.ballId).toBe("base-1");
    rules.loadBase("base-1", 1);
    rules.recoverShooter("base-1", 1, 40);
    expect(
      rules.shooters.queued(1).map((s) => [s.ballId, s.readyTick]),
    ).toEqual([
      ["base-1", 10],
      ["base-2", 10],
    ]);
    expect(rules.shooters.next(1)).toMatchObject({
      reason: "recovery",
      attribution,
    });
  });
  it("preserves the prior controller when a normal return faults before launch", () => {
    const rules = new SessionRules();
    rules.loadBase("base-1", 1);
    rules.launchBase("base-1", 1);
    rules.reducer.suspend("base-1");
    const attribution = { controller: 1 as const, attackEligible: true };
    rules.reducer.reactivate("base-1", attribution);
    rules.reducer.reduce([
      {
        kind: "drain",
        priority: "drain",
        tick: 1,
        microstep: 0,
        hitFraction: 0,
        featureId: "drain",
        ballId: "base-1",
        sequence: 0,
        eventId: "recovery-drain",
        defending: 2,
      },
    ]);
    rules.recoverTrough("base-1", 2, 500, 3);
    expect(rules.shooters.next(3)).toMatchObject({
      reason: "recovery",
      attribution,
    });
    expect(rules.shooters.load(3, 500, true)?.ballId).toBe("base-1");
    rules.loadBase("base-1", 3);
    rules.recoverShooter("base-1", 3, 510, 4);
    expect(rules.shooters.next(4)).toMatchObject({
      reason: "recovery",
      attribution,
    });
  });
  it("cancels pending captures and unlaunched extras at Results", () => {
    const rules = new SessionRules();
    for (const seat of [1, 2, 3, 4] as const) {
      rules.loadBase(`base-${seat}`, seat);
      rules.launchBase(`base-${seat}`, seat);
    }
    expect(rules.inventory.reserveCapture("second", "base-1", true)).toBe(true);
    const extras = rules.inventory.commitCapture("second");
    for (const ballId of extras)
      rules.shooters.enqueue({
        ballId,
        seat: 2,
        readyTick: 0,
        reason: "new-multiball",
        controller: 1,
      });
    expect(rules.shooters.load(2, 0, true)?.ballId).toBe(extras[0]);
    rules.loadBase(extras[0], 2);
    expect(rules.inventory.reserveCapture("pending", "base-2", false)).toBe(
      true,
    );
    rules.match.start();
    for (let i = 0; i < MATCH_TICKS; i++) rules.step(() => {});
    expect(rules.match.phase).toBe("results");
    expect(extras.map((id) => rules.inventory.get(id).state)).toEqual([
      "retired",
      "retired",
    ]);
    expect(rules.inventory.get("base-2").state).toBe("live");
    expect(rules.inventory.count).toBe(4);
    expect(rules.shooters.occupant(2)).toBeNull();
    expect(rules.shooters.queued(2)).toEqual([]);
  });
  it("scores once and queues the same base token at the defending seat", () => {
    const rules = new SessionRules();
    rules.loadBase("base-1", 1);
    rules.launchBase("base-1", 1);
    rules.reducer.reduce([
      {
        kind: "drain",
        priority: "drain",
        tick: 1,
        microstep: 0,
        hitFraction: 0,
        featureId: "d",
        ballId: "base-1",
        sequence: 0,
        eventId: "event",
        defending: 2,
      },
    ]);
    expect(rules.ledger.score(2)).toBe(-1000);
    expect(rules.inventory.get("base-1").state).toBe("trough");
    expect(rules.shooters.load(2, 480, true)).toBeNull();
    expect(rules.shooters.load(2, 481, true)?.ballId).toBe("base-1");
  });
  it("freezes scoring when a last-tick pause is acknowledged", () => {
    const rules = new SessionRules();
    rules.match.start();
    for (let tick = 0; tick < MATCH_TICKS - 1; tick++) rules.step(() => {});
    rules.step(() => rules.match.pause());
    expect(rules.match.phase).toBe("paused");
    // Even direct lifecycle calls cannot bypass the results freeze.
    rules.match.resume();
    expect(rules.match.phase).toBe("results");
    expect(rules.ledger.award("after-results", "pop", 1)).toBe(false);
    expect(() =>
      rules.reducer.reduce([
        {
          kind: "capture",
          priority: "admission",
          tick: MATCH_TICKS,
          microstep: 0,
          hitFraction: 0,
          featureId: "late-capture",
          ballId: "base-1",
          sequence: 0,
        },
      ]),
    ).not.toThrow();
  });
});
