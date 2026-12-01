import { beforeAll, expect, it, vi } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";

beforeAll(async () => {
  await RAPIER.init();
});

it("does not dispatch another seat after source resolution pauses the tick", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true, true);
  try {
    game.start();
    let dispatches = 0;
    const original = game["loadShooter"];
    game["loadShooter"] = (seat, tick) => {
      dispatches++;
      original.call(game, seat, tick);
    };
    game["resolveServiceSources"] = () => game.pause();
    const tick = game.rules.match.tick;
    expect(game.step()).toBe(false);
    expect(game.rules.match.phase).toBe("paused");
    expect(game.rules.match.tick).toBe(tick);
    expect(dispatches).toBe(0);
  } finally {
    game.dispose();
  }
});

it("does not recover a second faulted feed after a recovery fails in the same tick", () => {
  const game = new GameSimulation(2, 2, 144, 0, 4, true, true);
  try {
    game.start();
    for (let i = 0; i < 3000 && !game.isBallFeeding("base-2"); i++) game.step();
    expect(game.isBallFeeding("base-2")).toBe(true);
    const source = game["balls"].get("base-2")!.physics.body;
    const controller = game["pendingFeeds"].get(2)!.controller;
    controller.cancel();
    game["checkLiveBalls"] = () => {
      game["retireForService"]("base-1", 1, () => {
        throw new Error("first recovery cannot commit");
      });
    };
    game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(source.isValid()).toBe(true);
    expect(game["balls"].get("base-2")!.physics.body).toBe(source);
    expect(controller.phase).toBe("fault");
    expect(game.feeds[1].isOwnedBy(controller)).toBe(true);
    expect(game.recoveryLog).toEqual([]);
  } finally {
    vi.restoreAllMocks();
    game.dispose();
  }
});

it("keeps a retained launched shooter ball physically blocking without clearing a removed occupant", () => {
  const game = new GameSimulation(2, 1, 144, 0, 4, true, true);
  try {
    game.start();
    for (let i = 0; i < 500 && game.launchCount === 0; i++) game.step();
    expect(game.launchCount).toBe(1);
    const ball = game["balls"].get("base-1")!;
    expect(ball.lane).toBe(2);
    expect(ball.launched).toBe(true);
    for (const seat of [1, 2, 3, 4] as const) {
      game["serviceWaiting"].set(`primary-${seat}`, seat);
      game["serviceWaiting"].set(`overflow-${seat}`, seat);
      game["serviceOverflowWaiting"].add(`overflow-${seat}`);
    }
    const tick = game.rules.match.tick;
    game["laneProgress"].set("base-1", {
      best: 1,
      last: tick - 3600,
      retry: tick,
    });
    game["checkShooters"](tick);
    expect(game.rules.match.phase).toBe("paused");
    expect(game["pendingServiceSources"].has("base-1")).toBe(true);
    expect(game.rules.shooters.occupant(2)).toBeNull();
    expect(game["balls"].get("base-1")!.physics.body).toBe(ball.physics.body);
    game.resume();
    expect(() => game.step()).not.toThrow();
    expect(game.rules.match.phase).toBe("running");
    expect(ball.physics.body.isValid()).toBe(true);
  } finally {
    game.dispose();
  }
});

it.each([false, true])(
  "keeps the original shooter body if recovery rules throw after commit=%s",
  (commitFirst) => {
    const game = new GameSimulation(1, 1, 144, 0, 4, true, true);
    const original = game.rules.recoverShooter.bind(game.rules);
    const recover = vi
      .spyOn(game.rules, "recoverShooter")
      .mockImplementationOnce((...args) => {
        if (commitFirst) original(...args);
        throw new Error("simulated recovery rule failure");
      });
    try {
      game.start();
      const source = game["balls"].get("base-1")!.physics.body;
      const count = () => {
        let n = 0;
        game.world.forEachRigidBody(() => n++);
        return n;
      };
      const before = count();
      const rulesBefore = {
        inventory: game.rules.inventory.replayState(),
        shooter: game.rules.shooters.replayState(),
        reducer: game.rules.reducer.replayState(),
      };
      game["recoverBlockedShooter"](1, game.rules.match.tick);
      expect(game.rules.match.phase).toBe("paused");
      expect(game.faultMessage).toContain(
        "Recovery state could not be committed",
      );
      expect(source.isValid()).toBe(true);
      expect(game["balls"].get("base-1")!.physics.body).toBe(source);
      expect(count()).toBe(before);
      expect(
        game.serviceOverflows.every((p) => p.replayState().heldId === null),
      ).toBe(true);
      expect(game.rules.shooters.occupant(1)?.ballId).toBe("base-1");
      expect(game.rules.inventory.get("base-1").state).toBe("shooter");
      expect(game.rules.shooters.next(1)).toBeNull();
      expect({
        inventory: game.rules.inventory.replayState(),
        shooter: game.rules.shooters.replayState(),
        reducer: game.rules.reducer.replayState(),
      }).toEqual(rulesBefore);
      expect(game.recoveryLog).toHaveLength(0);
      game.resume();
      expect(game.rules.match.phase).toBe("running");
      game["recoverBlockedShooter"](1, game.rules.match.tick);
      expect(game.recoveryLog).toHaveLength(1);
    } finally {
      recover.mockRestore();
      game.dispose();
    }
  },
  30000,
);

it("rolls back a recovery interrupted between shooter removal and inventory update", () => {
  const game = new GameSimulation(1, 1, 144, 0, 4, true, true);
  try {
    game.start();
    const source = game["balls"].get("base-1")!.physics.body;
    const before = {
      inventory: game.rules.inventory.replayState(),
      shooter: game.rules.shooters.replayState(),
      reducer: game.rules.reducer.replayState(),
    };
    const recover = game.rules.inventory.recover.bind(game.rules.inventory);
    vi.spyOn(game.rules.inventory, "recover").mockImplementationOnce((id) => {
      recover(id);
      throw new Error("simulated interrupted inventory update");
    });
    game["recoverBlockedShooter"](1, game.rules.match.tick);
    expect(game.rules.match.phase).toBe("paused");
    expect(source.isValid()).toBe(true);
    expect(game["balls"].get("base-1")!.physics.body).toBe(source);
    expect({
      inventory: game.rules.inventory.replayState(),
      shooter: game.rules.shooters.replayState(),
      reducer: game.rules.reducer.replayState(),
    }).toEqual(before);
    expect(
      game.serviceOverflows.every((p) => p.replayState().heldId === null),
    ).toBe(true);
    game.resume();
    expect(game.rules.match.phase).toBe("running");
  } finally {
    vi.restoreAllMocks();
    game.dispose();
  }
});

it.each([
  ["unavailable", "checkpoint"],
  ["unavailable", "before"],
  ["unavailable", "after"],
  ["unavailable", "restore"],
  ["throw", "checkpoint"],
  ["throw", "before"],
  ["throw", "after"],
] as const)(
  "retains the real source when preparation is %s and queue failure is %s",
  (failure, failurePoint) => {
    const game = new GameSimulation(1, 1, 144, 0, 4, true, true);
    try {
      game.start();
      for (
        let i = 0;
        i < 1000 &&
        (game.rules.inventory.get("base-1").state !== "live" ||
          game["balls"].get("base-1")!.lane !== null);
        i++
      )
        game.step();
      const source = game["balls"].get("base-1")!.physics.body;
      const prepare = game["prepareServiceBall"];
      game["prepareServiceBall"] = () => {
        if (failure === "throw")
          throw new Error("simulated preparation failure");
        return null;
      };
      const result = game["retireForService"]("base-1", 1);
      game["prepareServiceBall"] = prepare;
      expect(result.held).toBe(true);
      expect(source.isValid()).toBe(true);
      expect(game["balls"].get("base-1")!.physics.body).toBe(source);
      expect(game["pendingServiceSources"].get("base-1")).toBe(1);
      game.rules.recover("base-1", 1, game.rules.match.tick);
      // Force the subsequent move to a different seat so rollback must undo a
      // real queue mutation, not merely preserve an identical queue entry.
      game["serviceWaiting"].set("occupied-primary", 1);
      const queueBefore = game.rules.shooters.replayState();
      const realMove = game.rules.shooters.moveRecovery.bind(
        game.rules.shooters,
      );
      const checkpoint = vi.spyOn(game.rules.shooters, "recoveryCheckpoint");
      if (failurePoint === "checkpoint")
        checkpoint.mockImplementationOnce(() => {
          throw new Error("simulated checkpoint failure");
        });
      if (failurePoint === "restore")
        checkpoint.mockImplementationOnce(() => () => {
          throw new Error("simulated checkpoint restore failure");
        });
      const move = vi
        .spyOn(game.rules.shooters, "moveRecovery")
        .mockImplementationOnce((id, seat) => {
          if (failurePoint === "after" || failurePoint === "restore")
            expect(realMove(id, seat)).toBe(true);
          throw new Error("simulated queue move failure");
        });
      const count = () => {
        let n = 0;
        game.world.forEachRigidBody(() => n++);
        return n;
      };
      const before = count();
      game["resolveServiceSources"](game.rules.match.tick);
      move.mockRestore();
      checkpoint.mockRestore();
      expect(count()).toBe(before);
      expect(source.isValid()).toBe(true);
      expect(game["balls"].get("base-1")!.physics.body).toBe(source);
      expect(game["pendingServiceSources"].has("base-1")).toBe(true);
      expect(game.rules.match.phase).toBe("paused");
      if (failurePoint !== "restore")
        expect(game.rules.shooters.replayState()).toEqual(queueBefore);
      expect(
        game.serviceOverflows.every((p) => p.replayState().heldId === null),
      ).toBe(true);
      game.resume();
      if (failurePoint === "restore") {
        expect(game.rules.match.phase).toBe("paused");
        expect(game.faultMessage).toContain("Reset practice");
        return;
      }
      game["resolveServiceSources"](game.rules.match.tick);
      expect(source.isValid()).toBe(false);
      expect(game["balls"].get("base-1")!.physics.body.isValid()).toBe(true);
      expect(game["pendingServiceSources"].has("base-1")).toBe(false);
    } finally {
      vi.restoreAllMocks();
      game.dispose();
    }
  },
  30000,
);

it("reserves four primary and four overflow service slots without refilling ahead of a waiting ball", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true, true);
  try {
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    game["balls"].clear();
    for (const seat of [1, 2, 3, 4] as const)
      expect(game["stageServiceBall"](`primary-${seat}`, seat)).toBe(true);
    for (const seat of [1, 2, 3, 4] as const)
      expect(game["stageServiceBall"](`overflow-${seat}`, seat)).toBe(true);
    expect(game["balls"].size).toBe(8);
    expect(game["serviceOverflowWaiting"].size).toBe(4);
    for (const seat of [1, 2, 3, 4] as const) {
      const ball = game["balls"].get(`overflow-${seat}`)!;
      expect(
        game.serviceOverflows[seat - 1].protects({
          id: ball.id,
          ...ball.physics,
        }),
      ).toBe(true);
    }
    const primary = game["balls"].get("primary-1")!;
    game.world.removeRigidBody(primary.physics.body);
    game["balls"].delete(primary.id);
    game["serviceWaiting"].delete(primary.id);
    expect(game["serviceTrayAvailable"](1, "later")).toBe(false);
    expect(game["stageServiceBall"]("later", 1)).toBe(false);
  } finally {
    game.dispose();
  }
});

it("does not place an older queued recovery behind a newer uncommitted primary", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true, true);
  try {
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    game["balls"].clear();
    for (const id of ["base-1", "base-2", "base-3", "base-4"])
      game.rules.shooters.cancel(id);
    game.rules.shooters.enqueue({
      ballId: "older",
      seat: 2,
      readyTick: 10,
      reason: "recovery",
      attribution: { controller: 2, attackEligible: true },
    });
    game.rules.shooters.enqueue({
      ballId: "newer",
      seat: 1,
      readyTick: 11,
      reason: "recovery",
      attribution: { controller: 1, attackEligible: false },
    });
    expect(game["stageServiceBall"]("newer", 1)).toBe(true);
    expect(game["serviceOverflowAvailable"](1, "older")).toBe(false);
    expect(game.rules.shooters.load(2, 10, true)?.ballId).toBe("older");
    expect(game["serviceOverflowAvailable"](1, "older")).toBe(false);
    game.rules.shooters.reserveHead(1, "newer");
    expect(game["serviceOverflowAvailable"](1, "older")).toBe(true);
  } finally {
    game.dispose();
  }
});

it("clears retired overflow bookkeeping at Results without removing the visible ball", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true, true);
  try {
    game.start();
    for (let i = 0; i < 150; i++) game.step();
    expect(game.rules.inventory.reserveCapture("capture", "base-1", true)).toBe(
      true,
    );
    const [extra] = game.rules.inventory.commitCapture("capture");
    game["serviceWaiting"].set("occupied-primary", 1);
    expect(game["stageServiceBall"](extra, 1)).toBe(true);
    expect(game["serviceOverflowWaiting"].has(extra)).toBe(true);
    const body = game["balls"].get(extra)!.physics.body;
    while (game.rules.match.phase === "running") game.rules.step(() => {});
    game["cancelFeedsAtResults"]();
    expect(game.rules.inventory.get(extra).state).toBe("retired");
    expect(body.isValid()).toBe(true);
    expect(game["balls"].get(extra)!.physics.body).toBe(body);
    expect(game["serviceWaiting"].has(extra)).toBe(false);
    expect(game["serviceOverflowWaiting"].has(extra)).toBe(false);
    expect(game.serviceOverflows[0].replayState().heldId).toBeNull();
  } finally {
    game.dispose();
  }
});

it.each([2, 4])(
  "dispatches primary then overflow for two real recovery tokens at %s microsteps",
  (rate) => {
    const game = new GameSimulation(1, 2, 144, 0, rate, true, true);
    try {
      game.start();
      for (
        let i = 0;
        i < 3000 &&
        (game.launchCount < 2 ||
          [...game["balls"].values()].some((b) => b.lane !== null));
        i++
      )
        game.step();
      expect(game.launchCount).toBe(2);
      expect(game.rules.match.phase).toBe("running");
      const tick = game.rules.match.tick;
      const launched = new Set<string>();
      const expected = new Map<string, { body: number; collider: number }>();
      for (const id of ["base-1", "base-2"]) {
        const source = game["balls"].get(id)!;
        game.world.removeRigidBody(source.physics.body);
        game["balls"].delete(id);
        game.rules.recover(id, 1, tick);
        expect(game["stageServiceBall"](id, 1)).toBe(true);
        const physical = game["balls"].get(id)!.physics;
        expected.set(id, {
          body: physical.body.handle,
          collider: physical.collider.handle,
        });
      }
      expect(game["serviceOverflowWaiting"].has("base-2")).toBe(true);
      let sawPrimary = false,
        sawOverflow = false;
      for (
        let i = 0;
        i < 9000 && launched.size < 2 && game.rules.match.phase === "running";
        i++
      ) {
        game.step();
        const pending = game["pendingServices"].get(1);
        if (
          process.env.OVERFLOW_TRACE &&
          i % 240 === 0 &&
          pending?.serve.ballId === "base-2"
        )
          process.stderr.write(
            JSON.stringify({
              i,
              tick: game.rules.match.tick,
              phase: pending.controller.phase,
              state: pending.controller.replayState(),
              balls: [...game["balls"]].map(([id, b]) => ({
                id,
                p: b.physics.body.translation(),
                v: b.physics.body.linvel(),
                lane: b.lane,
                launched: b.launched,
              })),
            }) + "\n",
          );
        if (pending?.serve.ballId === "base-1") sawPrimary = true;
        if (pending?.serve.ballId === "base-2") sawOverflow = true;
        for (const id of ["base-1", "base-2"]) {
          const record = game["balls"].get(id);
          const current = record?.physics;
          if (current && !launched.has(id)) {
            expect(
              { body: current.body.handle, collider: current.collider.handle },
              JSON.stringify({
                id,
                tick: game.rules.match.tick,
                phase: game.rules.match.phase,
                fault: game.faultMessage,
                log: game.recoveryLog,
                service: game["pendingServices"]
                  .get(1)
                  ?.controller.replayState(),
                pocket: game.serviceOverflows[0].replayState(),
              }),
            ).toEqual(expected.get(id));
            if (record.launched) launched.add(id);
          }
        }
      }
      expect(game.faultMessage).toBeNull();
      expect(game.rules.match.phase).toBe("running");
      expect(sawPrimary).toBe(true);
      expect(sawOverflow).toBe(true);
      expect([...launched].sort()).toEqual(["base-1", "base-2"]);
      expect(game["serviceOverflowWaiting"].size).toBe(0);
      expect(game.feeds[0].reservationKind).toBeNull();
    } finally {
      game.dispose();
    }
  },
  60000,
);

it.each([2, 4])(
  "completes a seat 2 overflow handoff amid four real balls at %s microsteps",
  (rate) => {
    const game = new GameSimulation(1, 4, 144, 0, rate, true, true);
    try {
      game.start();
      for (
        let i = 0;
        i < 4000 &&
        (game.launchCount < 4 ||
          [...game["balls"].values()].some((ball) => ball.lane !== null));
        i++
      )
        game.step();
      expect(game.launchCount).toBe(4);
      const tick = game.rules.match.tick;
      const bodies = new Map<string, RAPIER.RigidBody>();
      for (const id of ["base-1", "base-2"]) {
        const old = game["balls"].get(id)!;
        game.world.removeRigidBody(old.physics.body);
        game["balls"].delete(id);
        game.rules.recover(id, 2, tick);
        expect(game["stageServiceBall"](id, 2)).toBe(true);
        bodies.set(id, game["balls"].get(id)!.physics.body);
      }
      const launched: string[] = [];
      for (
        let i = 0;
        i < 9000 && launched.length < 2 && game.rules.match.phase === "running";
        i++
      ) {
        game.step();
        for (const id of ["base-1", "base-2"]) {
          const record = game["balls"].get(id);
          if (!launched.includes(id) && record?.launched) {
            expect(record.physics.body).toBe(bodies.get(id));
            launched.push(id);
          }
        }
      }
      expect(game.faultMessage).toBeNull();
      expect(game.recoveryLog).toEqual([]);
      expect(launched).toEqual(["base-1", "base-2"]);
      expect(game.feeds[1].reservationKind).toBeNull();
    } finally {
      game.dispose();
    }
  },
  60000,
);

it.each([2, 4])(
  "retains real balls through sequential seat 1 and 2 service at %s microsteps",
  (rate) => {
    const game = new GameSimulation(1, 4, 144, 0, rate, true, true);
    try {
      game.start();
      for (
        let i = 0;
        i < 4000 &&
        (game.launchCount < 4 ||
          [...game["balls"].values()].some((ball) => ball.lane !== null));
        i++
      )
        game.step();
      expect(game.launchCount).toBe(4);
      for (const seat of [1, 2] as const) {
        const ids = [...game["balls"].values()]
          .filter(
            (ball) =>
              ball.lane === null &&
              game.rules.inventory.get(ball.id).state === "live",
          )
          .map((ball) => ball.id)
          .sort()
          .slice(0, 2);
        expect(ids).toHaveLength(2);
        const bodies = new Map<string, RAPIER.RigidBody>();
        for (const id of ids) {
          const old = game["balls"].get(id)!;
          game.world.removeRigidBody(old.physics.body);
          game["balls"].delete(id);
          game.rules.recover(id, seat, game.rules.match.tick);
          expect(game["stageServiceBall"](id, seat)).toBe(true);
          bodies.set(id, game["balls"].get(id)!.physics.body);
        }
        for (
          let i = 0;
          i < 10000 &&
          game.rules.match.phase === "running" &&
          ids.some((id) => {
            const ball = game["balls"].get(id);
            return !ball?.launched || ball.lane !== null;
          });
          i++
        )
          game.step();
        expect(game.faultMessage).toBeNull();
        expect(game.recoveryLog).toEqual([]);
        for (const id of ids) {
          const ball = game["balls"].get(id)!;
          expect(ball.physics.body).toBe(bodies.get(id));
          expect(ball.launched).toBe(true);
          expect(ball.lane).toBeNull();
        }
      }
    } finally {
      game.dispose();
    }
  },
  90000,
);
