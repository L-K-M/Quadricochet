import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { openingOrder } from "../src/core/match";
import { GameSimulation } from "../src/simulation/game";
import { FLIPPER_STROKE, RAISE_TIME_S } from "../src/physics/flipper";
import { MATCH_TICKS } from "../src/core/clock";
import { serve } from "../src/core/scoring";
beforeAll(async () => {
  await RAPIER.init();
});
describe("integrated game core", () => {
  it("emits one audible reset cue when a completed bank physically starts resetting", () => {
    const game = new GameSimulation(1, 1, 144);
    try {
      const bank = game.banks[0];
      for (const target of bank.targets) bank.knock(target.id, 0);
      game.start();
      const cues = [];
      for (let i = 0; i < 300 && game.rules.match.phase === "running"; i++) {
        game.step();
        cues.push(
          ...game.takeCues().filter((cue) => cue.kind === "target-reset"),
        );
      }
      expect(cues).toHaveLength(1);
      expect(cues[0].source).toBe("reset-1");
      expect(cues[0].tick).toBeGreaterThanOrEqual(180);
    } finally {
      game.dispose();
    }
  });
  it("emits one bank chime when three accepted target events complete the bank", () => {
    const game = new GameSimulation();
    try {
      game.rules.reducer.addBall("cue-test", serve(1));
      const targets = game.banks[0].targets;
      for (let i = 0; i < 3; i++)
        game.rules.reducer.reduce([
          {
            kind: "score",
            priority: "score",
            eventId: `cue-${i}`,
            feature: "target",
            featureId: targets[i].id,
            ballId: "cue-test",
            tick: i,
            microstep: 0,
            hitFraction: 0,
            sequence: i,
          },
        ]);
      expect(game.takeCues().map((cue) => cue.kind)).toEqual([
        "target",
        "target",
        "target",
        "bank",
      ]);
      expect(game.rules.ledger.score(1)).toBe(1750);
      expect(game.locks[0].state).toBe("lit");
      game.rules.reducer.reduce([
        {
          kind: "score",
          priority: "score",
          eventId: "duplicate-target",
          feature: "target",
          featureId: targets[0].id,
          ballId: "cue-test",
          tick: 4,
          microstep: 0,
          hitFraction: 0,
          sequence: 4,
        },
      ]);
      expect(game.takeCues()).toEqual([]);
      expect(game.rules.ledger.score(1)).toBe(1750);
    } finally {
      game.dispose();
    }
  });
  it("runs four microsteps per tick without changing flipper stroke time", () => {
    const game = new GameSimulation();
    try {
      expect(game.world.timestep).toBeCloseTo(1 / 960, 8);
      game.start();
      game.setAction(1, "left", true);
      const flipper = game.flippers.find(
        (item) => item.player === 1 && item.side === "left" && !item.upper,
      )!;
      // One 240 Hz tick short of the calibrated raise time.
      const ticks = Math.ceil(RAISE_TIME_S * 240) - 1;
      for (let i = 0; i < ticks; i++) game.step();
      expect(flipper.physics.motion.angle).toBeLessThan(FLIPPER_STROKE);
      game.step();
      expect(flipper.physics.motion.angle).toBe(FLIPPER_STROKE);
    } finally {
      game.dispose();
    }
  });
  it("holds a scheduled opening until another ball clears its shooter path", () => {
    const game = new GameSimulation();
    try {
      const first = openingOrder(0, 0)[0],
        other = first === 1 ? 2 : 1;
      const blocker = game
        .getBallBodies()
        .find((b) => b.id === `base-${other}`)!.body;
      const lane = game.lanes[first - 1],
        frame = cornerFrame(first);
      blocker.setTranslation(
        cornerPoint(frame, 0.3, lane.side * 0.26, 0.025),
        true,
      );
      blocker.setLinvel({ x: 0, y: 0, z: 0 }, true);
      game.start();
      game.step();
      expect(game.rules.inventory.get(`base-${first}`).state).toBe("shooter");
      expect(game.launchCount).toBe(0);
      blocker.setTranslation({ x: 0, y: 0.3, z: 0 }, true);
      blocker.setLinvel({ x: 0, y: 0, z: 0 }, true);
      for (
        let i = 0;
        i < 30 && game.rules.inventory.get(`base-${first}`).state === "shooter";
        i++
      )
        game.step();
      expect(game.rules.inventory.get(`base-${first}`).state).toBe("live");
      expect(game.releasedBallIds).toContain(`base-${first}`);
    } finally {
      game.dispose();
    }
  });
  it("pauses and preserves a shooter token when its launch path remains blocked", () => {
    const game = new GameSimulation();
    try {
      const first = openingOrder(0, 0)[0],
        other = first === 1 ? 2 : 1;
      const blocker = game
        .getBallBodies()
        .find((b) => b.id === `base-${other}`)!.body;
      const lane = game.lanes[first - 1],
        frame = cornerFrame(first);
      const position = cornerPoint(frame, 0.3, lane.side * 0.26, 0.025);
      game.start();
      for (let i = 0; i < 3700 && game.rules.match.phase === "running"; i++) {
        blocker.setTranslation(position, true);
        blocker.setLinvel({ x: 0, y: 0, z: 0 }, true);
        game.step();
      }
      expect(game.rules.match.phase).toBe("paused");
      expect(game.recoveryLog).toContainEqual(
        expect.objectContaining({
          ballId: `base-${first}`,
          feature: `shooter-${first}`,
          seed: 0,
        }),
      );
      expect(game.rules.inventory.get(`base-${first}`).state).toBe("trough");
      expect(game.rules.shooters.queued(first)).toContainEqual(
        expect.objectContaining({
          ballId: `base-${first}`,
          reason: "recovery",
        }),
      );
    } finally {
      game.dispose();
    }
  }, 30000);
  it("retries the last physics tick after a real pre-physics shooter recovery", () => {
    const game = new GameSimulation();
    try {
      const blocker = game.getBallBodies().find((b) => b.id === "base-2")!.body;
      const lane = game.lanes[0],
        frame = cornerFrame(1);
      blocker.setTranslation(
        cornerPoint(frame, 0.3, lane.side * 0.26, 0.025),
        true,
      );
      blocker.setLinvel({ x: 0, y: 0, z: 0 }, true);
      game.start();
      for (let tick = 0; tick < MATCH_TICKS - 1; tick++)
        game.rules.match.clock.advance();
      const internals = game as unknown as {
        blockedLaunchSince: (number | null)[];
        pendingOpening: boolean[];
      };
      internals.blockedLaunchSince[0] = MATCH_TICKS - 1 - 3600;
      internals.pendingOpening[0] = true;
      expect(game.step()).toBe(false);
      expect(game.rules.match.phase).toBe("paused");
      expect(game.rules.match.tick).toBe(MATCH_TICKS - 1);
      expect(game.faultMessage).toContain("obstructed shooter");
      expect(game.recoveryLog).toContainEqual(
        expect.objectContaining({ ballId: "base-1", feature: "shooter-1" }),
      );
      blocker.setTranslation({ x: 0, y: 0.3, z: 0 }, true);
      blocker.setLinvel({ x: 0, y: 0, z: 0 }, true);
      game.resume();
      expect(game.step()).toBe(true);
      expect(game.rules.match.tick).toBe(MATCH_TICKS);
      expect(game.rules.match.phase).toBe("results");
      expect(game.rules.ledger.award("after-final-recovery", "pop", 1)).toBe(
        false,
      );
    } finally {
      game.dispose();
    }
  });
  it("recovers a drained token if its old body never clears the return", () => {
    const game = new GameSimulation(1, 1);
    try {
      game.start();
      game.step();
      const ball = game.getBallBodies()[0].body,
        frame = cornerFrame(1);
      ball.setTranslation(cornerPoint(frame, 0, 0, 0.05), true);
      ball.setLinvel(
        { x: -frame.normal.x, y: -frame.normal.y, z: -frame.normal.z },
        true,
      );
      for (
        let i = 0;
        i < 120 && game.rules.inventory.get("base-1").state !== "trough";
        i++
      )
        game.step();
      expect(game.rules.inventory.get("base-1").state).toBe("trough");
      for (let i = 0; i < 4200 && game.rules.match.phase === "running"; i++) {
        ball.setTranslation({ x: 0, y: 0.15, z: 0 }, true);
        ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
        game.step();
      }
      expect(game.rules.match.phase).toBe("paused");
      expect(game.recoveryLog).toContainEqual(
        expect.objectContaining({ ballId: "base-1", feature: "return-1" }),
      );
      expect(game.rules.inventory.get("base-1").state).toBe("trough");
      expect(game.rules.shooters.next(1)?.reason).toBe("recovery");
    } finally {
      game.dispose();
    }
  }, 30000);
  it("pauses and preserves a stuck token for service recovery", () => {
    const game = new GameSimulation(1, 1);
    try {
      game.start();
      for (let i = 0; i < 400; i++) game.step();
      const beforeRecovery = game.rules.ledger.score(1);
      const ball = game.getBallBodies()[0].body;
      ball.setTranslation({ x: 0, y: 0.1305, z: 0 }, true);
      ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
      ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
      for (let i = 0; i < 4000 && game.rules.match.phase === "running"; i++)
        game.step();
      expect(game.rules.match.phase).toBe("paused");
      expect(game.recoveryLog).toHaveLength(1);
      expect(game.rules.inventory.get("base-1").state).toBe("trough");
      expect(game.rules.ledger.score(1)).toBe(beforeRecovery);
    } finally {
      game.dispose();
    }
  });
  it("returns a drained practice ball and launches it again", () => {
    const game = new GameSimulation(1, 1);
    try {
      game.start();
      game.step();
      const frame = cornerFrame(1),
        p = cornerPoint(frame, 0, 0, 0.05),
        ball = game.getBallBodies()[0].body;
      ball.setTranslation(p, true);
      ball.setLinvel(
        { x: -frame.normal.x, y: -frame.normal.y, z: -frame.normal.z },
        true,
      );
      for (let i = 0; i < 2000; i++) game.step();
      expect(game.launchCount).toBeGreaterThan(1);
      expect(game.rules.match.phase).toBe("running");
    } finally {
      game.dispose();
    }
  });
  it("feeds practice balls through one shooter in sequence", () => {
    const game = new GameSimulation(2, 4);
    try {
      game.start();
      for (
        let i = 0;
        i < 3600 &&
        game.releasedBallIds.length < 4 &&
        game.rules.match.phase === "running";
        i++
      )
        game.step();
      expect(game.releasedBallIds).toEqual(
        expect.arrayContaining(["base-1", "base-2", "base-3", "base-4"]),
      );
      expect(game.rules.match.phase).toBe("running");
    } finally {
      game.dispose();
    }
  });
  it("loads four physical shooter balls and executes the staggered opening", () => {
    const game = new GameSimulation();
    try {
      expect(game.getBallBodies()).toHaveLength(4);
      for (let i = 1; i <= 4; i++)
        expect(game.rules.inventory.get(`base-${i}`).state).toBe("shooter");
      game.start();
      game.step();
      const first = openingOrder(0, 0)[0];
      expect(game.rules.inventory.get(`base-${first}`).state).toBe("live");
      expect(
        [1, 2, 3, 4].filter(
          (i) => game.rules.inventory.get(`base-${i}`).state === "live",
        ),
      ).toHaveLength(1);
      for (let i = 1; i < 120; i++) game.step();
      expect(
        [1, 2, 3, 4].map((i) => game.rules.inventory.get(`base-${i}`).state),
      ).toEqual(["live", "live", "live", "live"]);
    } finally {
      game.dispose();
    }
  });
});

it("does not requeue an already-started opening serve when a later seat interrupts the same tick", () => {
  const game = new GameSimulation(null, 4, 38);
  try {
    const blocker = game.getBallBodies().find((b) => b.id === "base-3")!.body;
    blocker.setTranslation(
      cornerPoint(cornerFrame(2), 0.3, game.lanes[1].side * 0.26, 0.025),
      true,
    );
    blocker.setLinvel({ x: 0, y: 0, z: 0 }, true);
    game.start();
    const state = game as unknown as {
      blockedLaunchSince: (number | null)[];
      pendingOpening: boolean[];
    };
    state.blockedLaunchSince[1] = -3600;
    state.pendingOpening[1] = true;
    expect(game.step()).toBe(false);
    expect(game.rules.shooters.isLaunching(1)).toBe(true);
    expect(state.pendingOpening[0]).toBe(false);
    game.resume();
    expect(game.step()).toBe(true);
    expect(state.pendingOpening[0]).toBe(false);
  } finally {
    game.dispose();
  }
});
