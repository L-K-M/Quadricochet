import { expect, it } from "vitest";
import { TickClock } from "../src/core/clock";
import { Inventory } from "../src/core/inventory";
import { MatchClock } from "../src/core/match";
import { ScoreLedger } from "../src/core/scoring";
import { EventReducer } from "../src/core/reducer";
import { ShooterQueues } from "../src/core/shooter";
import { LockCycle } from "../src/core/lock";
import { SessionRules } from "../src/core/session-rules";

it("captures inventory reservations and idempotence state without exposing live data", () => {
  const inventory = new Inventory(4);
  for (let i = 1; i <= 4; i++) {
    inventory.transition(`base-${i}`, "trough", "shooter");
    inventory.transition(`base-${i}`, "shooter", "live");
  }
  expect(inventory.reserveCapture("reservation", "base-1", false)).toBe(true);
  const snapshot = inventory.replayState();
  expect(snapshot.captures).toEqual([
    { id: "reservation", ballId: "base-1", extras: 0 },
  ]);
  expect(snapshot.lastTransitions.map(({ id }) => id)).toEqual([
    "base-2",
    "base-3",
    "base-4",
  ]);
  snapshot.tokens[0].state = "retired";
  snapshot.captures[0].ballId = "other";
  expect(inventory.get("base-1").state).toBe("capturing");
  expect(inventory.replayState().captures[0].ballId).toBe("base-1");
});

it("captures sorted pending deadlines as well as the clock tick", () => {
  const clock = new TickClock();
  clock.startTimer("z", 5);
  clock.startTimer("a", 3);
  clock.advance();
  const snapshot = clock.replayState();
  expect(snapshot).toEqual({
    tick: 1,
    deadlines: [
      { id: "a", deadline: 3 },
      { id: "z", deadline: 5 },
    ],
  });
  snapshot.deadlines[0].deadline = 999;
  expect(clock.replayState().deadlines[0].deadline).toBe(3);
});

it("captures hidden scoring, attribution, opening order and pending shooter state", () => {
  const match = new MatchClock(false, 1, 123);
  match.start();
  const clock = match.replayState();
  expect(clock.phase).toBe("running");
  expect(clock.openingOrder).toHaveLength(4);
  clock.openingOrder[0] = clock.openingOrder[1];
  expect(new Set(match.replayState().openingOrder).size).toBe(4);

  const ledger = new ScoreLedger();
  ledger.award("no-controller", "pop", null);
  const reducer = new EventReducer(ledger);
  reducer.addBall("base-1", { controller: 2, attackEligible: true });
  const score = ledger.replayState(),
    state = reducer.replayState();
  expect(score.seen).toContain("feature:no-controller");
  expect(state.balls[0].attribution).toEqual({
    controller: 2,
    attackEligible: true,
  });
  state.balls[0].attribution.controller = 3;
  expect(reducer.attribution("base-1").controller).toBe(2);

  const shooters = new ShooterQueues();
  shooters.enqueue({
    ballId: "base-1",
    seat: 1,
    readyTick: 3,
    reason: "recovery",
    attribution: { controller: 2, attackEligible: true },
  });
  shooters.load(1, 3, true);
  shooters.charge(1, 4);
  const shooter = shooters.replayState();
  expect(shooter.occupants[0]?.chargeStart).toBe(4);
  const serve = shooter.occupants[0]!.serve;
  if (serve.reason !== "recovery") throw new Error("wrong serve");
  serve.attribution.controller = 4;
  expect(shooters.occupant(1)).toMatchObject({
    attribution: { controller: 2, attackEligible: true },
  });
  const withExtra = {
    ballId: "base-2",
    seat: 2 as const,
    readyTick: 4,
    reason: "opening" as const,
    meta: { hidden: 1 },
  };
  shooters.enqueue(withExtra);
  expect(shooters.replayState().queues[1][0]).not.toHaveProperty("meta");
  withExtra.meta.hidden = 2;
  expect(shooters.replayState().queues[1][0]).not.toHaveProperty("meta");
});

it("captures an uncommitted lock reservation and its deadlines", () => {
  const inventory = new Inventory(4);
  for (let i = 1; i <= 4; i++) {
    inventory.transition(`base-${i}`, "trough", "shooter");
    inventory.transition(`base-${i}`, "shooter", "live");
  }
  const lock = new LockCycle(inventory);
  expect(lock.light(1)).toBe(true);
  expect(lock.reserve("capture-1", "base-1", 2)).toBe(true);
  const snapshot = lock.replayState();
  expect(snapshot.pending).toEqual({
    id: "capture-1",
    ballId: "base-1",
    second: false,
    reservedAt: 2,
  });
  expect(snapshot.deadline).toBe(4801);
  snapshot.pending!.ballId = "other";
  expect(lock.replayState().pending?.ballId).toBe("base-1");
});

it("captures registered balls and the connected session subsystems", () => {
  const session = new SessionRules(null, 4, 77);
  session.loadBase("base-1", 1);
  session.match.start();
  const snapshot = session.replayState();
  expect(snapshot.registered).toEqual(["base-1"]);
  expect(snapshot.inventory.tokens[0].state).toBe("shooter");
  expect(snapshot.reducer.balls[0]).toMatchObject({
    id: "base-1",
    active: false,
    attribution: { controller: 1, attackEligible: false },
  });
  snapshot.registered.push("other");
  expect(session.replayState().registered).toEqual(["base-1"]);
});
