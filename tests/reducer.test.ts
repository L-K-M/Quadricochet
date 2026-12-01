import { describe, expect, it } from "vitest";
import { EventReducer } from "../src/core/reducer";
import { ScoreLedger, serve } from "../src/core/scoring";

describe("microstep event reduction", () => {
  it("credits contact before an exact-tie drain and suppresses later scores", () => {
    const ledger = new ScoreLedger();
    const reducer = new EventReducer(ledger);
    reducer.addBall("ball", serve(1));
    const key = {
      tick: 0,
      microstep: 0,
      hitFraction: 100,
      ballId: "ball",
      sequence: 0,
    };
    reducer.reduce([
      {
        ...key,
        priority: "score",
        kind: "score",
        eventId: "pop",
        feature: "pop",
        featureId: "pop",
      },
      {
        ...key,
        priority: "drain",
        kind: "drain",
        eventId: "drain",
        defending: 2,
        featureId: "drain",
      },
      {
        ...key,
        priority: "flipper",
        kind: "flipper",
        player: 3,
        impulse: 0.02,
        featureId: "flipper3",
      },
      {
        ...key,
        priority: "flipper",
        kind: "flipper",
        player: 1,
        impulse: 0.01,
        featureId: "flipper1",
      },
    ]);
    expect(ledger.score(3)).toBe(2000);
    expect(ledger.score(2)).toBe(-1000);
    expect(ledger.score(1)).toBe(0);
  });
  it("latches the strongest simultaneous rotor contact after flipper attribution", () => {
    const drivers: Array<[string, number | null]> = [];
    const reducer = new EventReducer(new ScoreLedger(), {
      rotor: (_feature, ball, _impulse, attribution) =>
        drivers.push([ball, attribution.controller]),
    });
    reducer.addBall("a", serve(1));
    reducer.addBall("b", serve(2));
    const key = { tick: 0, microstep: 0, hitFraction: 1000000, sequence: 0 };
    reducer.reduce([
      {
        ...key,
        kind: "rotor-contact",
        priority: "score",
        featureId: "rotor",
        ballId: "a",
        impulse: 0.02,
      },
      {
        ...key,
        kind: "rotor-contact",
        priority: "score",
        featureId: "rotor",
        ballId: "b",
        impulse: 0.03,
      },
      {
        ...key,
        kind: "flipper",
        priority: "flipper",
        featureId: "f",
        ballId: "b",
        player: 3,
        impulse: 0.01,
      },
    ]);
    expect(drivers).toEqual([["b", 3]]);
  });
  it("samples a spinner after a same-bucket contact and scores its newly latched driver", () => {
    let driver: 1 | 2 | 3 | 4 | null = null;
    const ledger = new ScoreLedger();
    const reducer = new EventReducer(ledger, {
      rotor: (_feature, _ball, _impulse, attribution) => {
        driver = attribution.controller;
      },
      rotorStep: () => ({ turns: 1, driver }),
    });
    reducer.addBall("ball", serve(2));
    const key = {
      tick: 0,
      microstep: 0,
      hitFraction: 1000000,
      sequence: 0,
      priority: "score" as const,
      featureId: "spinner-1",
    };
    reducer.reduce([
      { ...key, kind: "rotor-step", ballId: "\uffff" },
      { ...key, kind: "rotor-contact", ballId: "ball", impulse: 0.02 },
    ]);
    expect(ledger.score(2)).toBe(100);
  });
  it("does not partially process a malformed batch or sample a rotor twice", () => {
    const ledger = new ScoreLedger();
    let samples = 0;
    const reducer = new EventReducer(ledger, {
      rotorStep: () => {
        samples++;
        return { turns: 1, driver: 1 };
      },
    });
    reducer.addBall("a", serve(1));
    const sample = {
      kind: "rotor-step" as const,
      priority: "score" as const,
      tick: 0,
      microstep: 0,
      hitFraction: 1000000,
      sequence: 0,
      featureId: "spinner",
      ballId: "\uffff",
    };
    const invalid = {
      kind: "score" as const,
      priority: "score" as const,
      tick: 0,
      microstep: 0,
      hitFraction: 1000000,
      sequence: 0,
      featureId: "z",
      ballId: "missing",
      eventId: "bad",
      feature: "pop" as const,
    };
    expect(() => reducer.reduce([sample, invalid])).toThrow("Unknown ball");
    expect(samples).toBe(0);
    expect(ledger.score(1)).toBe(0);
    reducer.reduce([sample, sample]);
    expect(samples).toBe(1);
    expect(ledger.score(1)).toBe(100);
    expect(() => reducer.addBall("\uffffx", serve(1))).toThrow(
      "Invalid ball ID",
    );
  });
  it("records a completing target before the bank bonus", () => {
    const ledger = new ScoreLedger();
    const reducer = new EventReducer(ledger, {
      score: () => ({ accepted: true, bonus: "bank" }),
    });
    reducer.addBall("a", serve(1));
    reducer.reduce([
      {
        kind: "score",
        priority: "score",
        tick: 0,
        microstep: 0,
        hitFraction: 1000000,
        sequence: 0,
        featureId: "target",
        ballId: "a",
        eventId: "target-a-0-0",
        feature: "target",
      },
    ]);
    expect(ledger.history().map((e) => e.reason)).toEqual(["target", "bank"]);
  });
  it("rejects capture before changing attribution when no inventory handler exists", () => {
    const ledger = new ScoreLedger();
    const reducer = new EventReducer(ledger);
    reducer.addBall("a", serve(1));
    const key = {
      tick: 0,
      microstep: 0,
      hitFraction: 1000000,
      sequence: 0,
      ballId: "a",
    };
    expect(() =>
      reducer.reduce([
        {
          ...key,
          kind: "flipper",
          priority: "flipper",
          featureId: "f",
          player: 2,
          impulse: 0.1,
        },
        { ...key, kind: "capture", priority: "admission", featureId: "lock" },
      ]),
    ).toThrow("Capture handler is not installed");
    expect(reducer.attribution("a")).toEqual(serve(1));
  });
  it("orders drain, timer and admission in one exact bucket", () => {
    const order: string[] = [];
    const reducer = new EventReducer(new ScoreLedger(), {
      drain: () => order.push("drain"),
      timer: () => order.push("timer"),
      admission: () => order.push("admission"),
    });
    reducer.addBall("a", serve(1));
    reducer.addBall("b", serve(2));
    const key = { tick: 0, microstep: 0, hitFraction: 0, sequence: 0 };
    reducer.reduce([
      {
        ...key,
        ballId: "b",
        featureId: "gate",
        priority: "admission",
        kind: "admission",
      },
      {
        ...key,
        ballId: "",
        featureId: "timer",
        priority: "timer",
        kind: "timer",
        timerId: "t",
      },
      {
        ...key,
        ballId: "a",
        featureId: "drain",
        priority: "drain",
        kind: "drain",
        eventId: "d",
        defending: 2,
      },
    ]);
    expect(order).toEqual(["drain", "timer", "admission"]);
  });
  it("retains latched spinner credit after drain and reactivates the same token", () => {
    const ledger = new ScoreLedger();
    const reducer = new EventReducer(ledger);
    reducer.addBall("b", serve(1));
    const key = { tick: 0, microstep: 0, ballId: "b", sequence: 0 };
    reducer.reduce([
      {
        ...key,
        hitFraction: 1,
        priority: "drain",
        kind: "drain",
        eventId: "d",
        defending: 2,
        featureId: "drain",
      },
    ]);
    reducer.reduce([
      {
        ...key,
        tick: 1,
        hitFraction: 1,
        priority: "score",
        kind: "latched-score",
        eventId: "spin",
        feature: "spinner",
        driver: 1,
        featureId: "spinner",
      },
    ]);
    expect(ledger.score(1)).toBe(100);
    reducer.reactivate("b", serve(2));
    expect(reducer.attribution("b")).toEqual(serve(2));
  });
  it("credits earlier feature before a later flipper contact", () => {
    const ledger = new ScoreLedger();
    const reducer = new EventReducer(ledger);
    reducer.addBall("b", serve(1));
    const key = { tick: 0, microstep: 0, ballId: "b", sequence: 0 };
    reducer.reduce([
      {
        ...key,
        hitFraction: 400,
        priority: "flipper",
        kind: "flipper",
        player: 2,
        impulse: 0.1,
        featureId: "f",
      },
      {
        ...key,
        hitFraction: 300,
        priority: "score",
        kind: "score",
        eventId: "s",
        feature: "target",
        featureId: "t",
      },
    ]);
    expect(ledger.score(1)).toBe(250);
    expect(reducer.attribution("b").controller).toBe(2);
  });
});
