import { beforeAll, expect, it, vi } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { hiddenBelowPlayfield } from "../src/physics/return-visibility";
import { MATCH_TICKS } from "../src/core/clock";
import { ShooterFeedControllerLab } from "../src/physics/shooter-feed-controller-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([false, true])(
  "waits for a busy feeder without replacing the covered returning ball (curb=%s)",
  (curb) => {
    const game = new GameSimulation(2, 1, 144, 0, 4, false, false, curb);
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
      expect(game.rules.inventory.get("base-1").state).toBe("live");
      const body = game["balls"].get("base-1")!.physics.body;
      const frame = cornerFrame(2);
      body.setTranslation(cornerPoint(frame, 0, 0, 0.05), true);
      body.setLinvel(
        { x: -frame.normal.x, y: -frame.normal.y, z: -frame.normal.z },
        true,
      );
      for (
        let i = 0;
        i < 500 && game.rules.inventory.get("base-1").state !== "trough";
        i++
      )
        game.step();
      expect(game.rules.inventory.get("base-1").state).toBe("trough");
      const owner = {};
      expect(game.feeds[1].claim(owner, "service")).toBe(true);
      for (let i = 0; i < 800 && game.rules.match.phase === "running"; i++)
        game.step();
      expect(game.rules.match.phase).toBe("running");
      expect(game["balls"].get("base-1")!.physics.body).toBe(body);
      expect(body.isValid()).toBe(true);
      expect(game.isBallFeeding("base-1")).toBe(false);
      expect(game.rules.shooters.next(2)?.ballId).toBe("base-1");
      game.feeds[1].release(owner);
      for (
        let i = 0;
        i < 1800 &&
        !game.isBallFeeding("base-1") &&
        game.rules.match.phase === "running";
        i++
      )
        game.step();
      expect(game.isBallFeeding("base-1")).toBe(true);
      expect(body.isValid()).toBe(false);
      expect(game["balls"].get("base-1")!.physics.body.isValid()).toBe(true);
      for (
        let i = 0;
        i < 1800 &&
        game.isBallFeeding("base-1") &&
        game.rules.match.phase === "running";
        i++
      )
        game.step();
      expect(game.rules.match.phase).toBe("running");
      expect(game.isBallFeeding("base-1")).toBe(false);
      expect(game.rules.shooters.occupant(2)?.ballId).toBe("base-1");
    } finally {
      game.dispose();
    }
  },
  30000,
);

it.each([false, true])(
  "rolls back a feeder startup failure after acquisition=%s",
  (acquireFirst) => {
    const game = new GameSimulation(2, 2, 144);
    const originalBegin = ShooterFeedControllerLab.prototype.begin;
    const begin = vi
      .spyOn(ShooterFeedControllerLab.prototype, "begin")
      .mockImplementationOnce(function (
        this: ShooterFeedControllerLab,
        target,
        tick,
      ) {
        if (acquireFirst) originalBegin.call(this, target, tick);
        throw new Error("simulated feed startup failure");
      });
    try {
      game.start();
      let failure: unknown;
      for (let i = 0; i < 2500 && !failure; i++) {
        try {
          game.step();
        } catch (error) {
          failure = error;
        }
      }
      expect(failure).toBeInstanceOf(Error);
      expect((failure as Error).message).toBe("simulated feed startup failure");
      const replacement = begin.mock.calls[0][0].body;
      expect(replacement.isValid()).toBe(false);
      expect(game["balls"].has("base-2")).toBe(false);
      expect(game.rules.shooters.replayState().reservations[1]).toBeNull();
      expect(game.feeds[1].reservationKind).toBeNull();
      expect(game.rules.shooters.next(2)?.ballId).toBe("base-2");
      begin.mockRestore();
      for (let i = 0; i < 2000 && !game.isBallFeeding("base-2"); i++)
        game.step();
      expect(game.isBallFeeding("base-2")).toBe(true);
    } finally {
      begin.mockRestore();
      game.dispose();
    }
  },
  30000,
);

it("retains a moved feeder and its lease if startup cannot be rolled back", () => {
  const game = new GameSimulation(2, 2, 144);
  const original = ShooterFeedControllerLab.prototype.begin;
  const begin = vi
    .spyOn(ShooterFeedControllerLab.prototype, "begin")
    .mockImplementationOnce(function (
      this: ShooterFeedControllerLab,
      target,
      tick,
    ) {
      original.call(this, target, tick);
      this.beforeStep(game.world.timestep, tick, [target]);
      game.world.step();
      this.afterStep(game.world);
      throw new Error("simulated moved startup failure");
    });
  try {
    game.start();
    for (let i = 0; i < 2500 && game.rules.match.phase === "running"; i++)
      game.step();
    expect(game.rules.match.phase).toBe("paused");
    const pending = game["pendingFeeds"].get(2);
    expect(pending?.controller.fault).toBeTruthy();
    expect(game.feeds[1].reservationKind).toBe("feed");
    expect(game.rules.shooters.replayState().reservations[1]).toBe("base-2");
    expect(game["balls"].get("base-2")!.physics.body.isValid()).toBe(true);
    begin.mockRestore();
    game.resume();
    expect(game.rules.match.phase).toBe("paused");
    expect(game.faultMessage).toContain("moved during");
    expect(game["pendingFeeds"].get(2)).toBe(pending);
    expect(game.feeds[1].reservationKind).toBe("feed");
  } finally {
    begin.mockRestore();
    game.dispose();
  }
}, 30000);

it("finishes the physically reserved feed before a reassigned older recovery", () => {
  const game = new GameSimulation(2, 2, 144);
  try {
    game.start();
    for (let i = 0; i < 2500 && !game.isBallFeeding("base-2"); i++) game.step();
    expect(game.isBallFeeding("base-2")).toBe(true);
    game.rules.shooters.enqueue({
      ballId: "older-test",
      seat: 1,
      readyTick: 0,
      reason: "recovery",
      attribution: { controller: 3, attackEligible: true },
    });
    expect(game.rules.shooters.moveRecovery("older-test", 2)).toBe(true);
    expect(game.rules.shooters.next(2)?.ballId).toBe("base-2");
    for (
      let i = 0;
      i < 2500 &&
      game.isBallFeeding("base-2") &&
      game.rules.match.phase === "running";
      i++
    )
      game.step();
    expect(game.rules.match.phase).toBe("running");
    expect(game.isBallFeeding("base-2")).toBe(false);
    expect(game.rules.shooters.occupant(2)?.ballId).toBe("base-2");
    expect(game.rules.shooters.next(2)?.ballId).toBe("older-test");
  } finally {
    game.dispose();
  }
}, 30000);

it.each(
  [0, 9, 144, 123].flatMap((seed) =>
    [0, 1, 2, 3].map((rotation) => [seed, rotation] as const),
  ),
)("releases openings on schedule for seed %s rotation %s", (seed, rotation) => {
  const game = new GameSimulation(null, 4, seed, rotation);
  try {
    game.start();
    const ticks: number[] = [];
    let launches = 0;
    for (let i = 0; i < 150; i++) {
      const tick = game.rules.match.tick;
      game.step();
      if (game.launchCount !== launches) {
        launches = game.launchCount;
        ticks.push(tick);
      }
    }
    expect(ticks).toEqual([0, 29, 58, 87]);
  } finally {
    game.dispose();
  }
});

it.each([-0.001, 0, 0.001])(
  "clears all four opening lanes with a %s m lateral starting variation",
  (offset) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      for (const ball of game.getBallBodies()) {
        const seat = Number(ball.id.slice(-1)) as 1 | 2 | 3 | 4;
        const lane = game.lanes[seat - 1];
        ball.body.setTranslation(
          cornerPoint(
            cornerFrame(seat),
            0.1035,
            lane.side * (0.248 + offset),
            0.0235,
          ),
          true,
        );
      }
      game.start();
      const crossed = new Set<string>();
      for (
        let i = 0;
        i < 480 && crossed.size < 4 && game.rules.match.phase === "running";
        i++
      ) {
        game.step();
        for (const ball of game.getBallBodies()) {
          const seat = Number(ball.id.slice(-1)) as 1 | 2 | 3 | 4;
          const f = cornerFrame(seat),
            p = ball.body.translation(),
            d = {
              x: p.x - f.origin.x,
              y: p.y - f.origin.y,
              z: p.z - f.origin.z,
            };
          const u = d.x * f.inward.x + d.y * f.inward.y + d.z * f.inward.z;
          const s = d.x * f.right.x + d.y * f.right.y + d.z * f.right.z;
          if (
            u >= 0.46 &&
            Math.abs(s - game.lanes[seat - 1].side * 0.26) < 0.07
          )
            crossed.add(ball.id);
        }
      }
      expect([...crossed].sort()).toEqual([
        "base-1",
        "base-2",
        "base-3",
        "base-4",
      ]);
      expect(game.rules.match.phase).toBe("running");
    } finally {
      game.dispose();
    }
  },
  30000,
);

it("keeps shooter canopies clear of all four moving flaps", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    for (const ball of game.getBallBodies())
      game.world.removeRigidBody(ball.body);
    for (const open of [false, true]) {
      for (const lane of game.lanes) lane.flap.requestOpen(open);
      for (let i = 0; i < 300; i++) {
        for (const lane of game.lanes) lane.flap.step(game.world.timestep, []);
        game.world.step();
        for (const lane of game.lanes) {
          const contact = lane.roof!.contactCollider(lane.flap.collider, 0);
          expect(contact === null || contact.distance >= -0.0001).toBe(true);
        }
      }
    }
  } finally {
    game.dispose();
  }
});

it("holds the opening launcher for a fast ball approaching its path", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const seat = 3,
      lane = game.lanes[seat - 1],
      f = cornerFrame(seat);
    const other = game
      .getBallBodies()
      .find((ball) => ball.id === "base-1")!.body;
    other.setTranslation(cornerPoint(f, 0.6, lane.side * 0.26, 0.03), true);
    other.setLinvel(
      { x: -12 * f.inward.x, y: -12 * f.inward.y, z: -12 * f.inward.z },
      true,
    );
    game.start();
    game.step();
    expect(game.launchCount).toBe(0);
    expect(game.rules.inventory.get("base-3").state).toBe("shooter");
  } finally {
    game.dispose();
  }
});

it.each(
  ([1, 2, 3, 4] as const).flatMap((seat) =>
    [0.0235, 0.06, 0.085, 0.12, 0.2].flatMap((height) =>
      [2, 6, 12].map((speed) => [seat, height, speed] as const),
    ),
  ),
)(
  "prevents a return entering closed shooter %s at height %s and speed %s",
  (seat, height, speed) => {
    const game = new GameSimulation(null, 4, 144),
      world = game.world;
    try {
      const lane = game.lanes[seat - 1],
        f = cornerFrame(seat);
      for (const ball of game.getBallBodies()) world.removeRigidBody(ball.body);
      lane.flap.requestOpen(false);
      for (let i = 0; i < 300; i++) {
        lane.flap.step(world.timestep, []);
        world.step();
      }
      expect(lane.flap.openness).toBeLessThan(0.001);
      const p = cornerPoint(f, 0.47, lane.side * 0.26, height);
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setLinvel(
            -speed * f.inward.x,
            -speed * f.inward.y,
            -speed * f.inward.z,
          )
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      let entered = false;
      for (let i = 0; i < 960; i++) {
        world.step();
        const q = ball.translation(),
          d = { x: q.x - f.origin.x, y: q.y - f.origin.y, z: q.z - f.origin.z };
        const u = d.x * f.inward.x + d.y * f.inward.y + d.z * f.inward.z,
          s = d.x * f.right.x + d.y * f.right.y + d.z * f.right.z,
          h = d.x * f.normal.x + d.y * f.normal.y + d.z * f.normal.z;
        if (
          u > 0.05 &&
          u < 0.37 &&
          Math.abs(s - lane.side * 0.26) < 0.03 &&
          h < 0.055
        )
          entered = true;
      }
      expect(entered).toBe(false);
    } finally {
      game.dispose();
    }
  },
  30000,
);

it.each([1, 2, 3, 4] as const)(
  "physically feeds a practice return drained at corner %s to the selected shooter",
  (drain) => {
    const game = new GameSimulation(2, 1, 144);
    try {
      game.start();
      game.step();
      const original = game.getBallBodies()[0].body,
        frame = cornerFrame(drain);
      original.setTranslation(cornerPoint(frame, 0, 0, 0.05), true);
      original.setLinvel(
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
      const serve = game.rules.shooters.next(2)!;
      expect(serve.reason).toBe("normal-drain-return");
      let feederBody: RAPIER.RigidBody | null = null,
        sourceWasHidden = false;
      for (
        let i = 0;
        i < 1800 && !feederBody && game.rules.match.phase === "running";
        i++
      ) {
        const hidden = hiddenBelowPlayfield(original);
        game.step();
        const current = game
          .getBallBodies()
          .find((ball) => ball.id === "base-1")?.body;
        if (current && current !== original) {
          feederBody = current;
          sourceWasHidden = hidden;
        }
      }
      expect(game.rules.match.phase).toBe("running");
      expect(feederBody).not.toBeNull();
      expect(sourceWasHidden).toBe(true);
      expect(game.rules.match.tick).toBeGreaterThanOrEqual(serve.readyTick);
      expect(game.isBallFeeding("base-1")).toBe(true);
      const start = feederBody!.translation();
      for (
        let i = 0;
        i < 2400 &&
        game.isBallFeeding("base-1") &&
        game.rules.match.phase === "running";
        i++
      )
        game.step();
      expect(game.rules.match.phase).toBe("running");
      expect(game.isBallFeeding("base-1")).toBe(false);
      const current = game
        .getBallBodies()
        .find((ball) => ball.id === "base-1")!.body;
      expect(current).toBe(feederBody);
      const finish = current.translation();
      expect(
        Math.hypot(finish.x - start.x, finish.y - start.y, finish.z - start.z),
      ).toBeGreaterThan(0.08);
      expect(game.rules.inventory.get("base-1").state).toBe("shooter");
      expect(game.feeds[1].gate.openness).toBeLessThan(0.001);
      expect(game.takeCues().some((cue) => cue.kind === "gate")).toBe(true);
      for (
        let i = 0;
        i < 1200 &&
        game.launchCount < 2 &&
        game.rules.match.phase === "running";
        i++
      )
        game.step();
      expect(game.launchCount).toBeGreaterThan(1);
      expect(game.rules.match.phase).toBe("running");
    } finally {
      game.dispose();
    }
  },
  30000,
);

it("queues two simultaneous practice drains through one physical shooter feed", () => {
  const game = new GameSimulation(2, 2, 144);
  try {
    game.start();
    for (let i = 0; i < 4000 && game.rules.match.phase === "running"; i++) {
      game.step();
      if (
        ["base-1", "base-2"].every(
          (id) => game.rules.inventory.get(id).state === "live",
        ) &&
        !game.rules.shooters.occupant(2)
      )
        break;
    }
    expect(game.rules.match.phase).toBe("running");
    expect(game.rules.shooters.occupant(2)).toBeNull();
    const frame = cornerFrame(1);
    for (const [index, id] of ["base-1", "base-2"].entries()) {
      const ball = game.getBallBodies().find((entry) => entry.id === id)!.body;
      ball.setTranslation(
        cornerPoint(frame, -0.0175, index ? 0.015 : -0.015, 0.002),
        true,
      );
      ball.setLinvel(
        {
          x: -6 * frame.normal.x,
          y: -6 * frame.normal.y,
          z: -6 * frame.normal.z,
        },
        true,
      );
    }
    for (
      let i = 0;
      i < 120 &&
      !["base-1", "base-2"].every(
        (id) => game.rules.inventory.get(id).state === "trough",
      );
      i++
    )
      game.step();
    expect(
      ["base-1", "base-2"].map((id) => game.rules.inventory.get(id).state),
    ).toEqual(["trough", "trough"]);
    game.takeCues();
    let troughCues = 0;
    const fed = new Set<string>(),
      returned = new Set<string>();
    for (
      let i = 0;
      i < 7200 && returned.size < 2 && game.rules.match.phase === "running";
      i++
    ) {
      game.step();
      troughCues += game
        .takeCues()
        .filter((cue) => cue.kind === "trough").length;
      for (const id of ["base-1", "base-2"]) {
        if (game.isBallFeeding(id)) fed.add(id);
        if (fed.has(id) && game.rules.inventory.get(id).state === "live")
          returned.add(id);
      }
    }
    expect(game.rules.match.phase).toBe("running");
    expect([...fed].sort()).toEqual(["base-1", "base-2"]);
    expect([...returned].sort()).toEqual(["base-1", "base-2"]);
    expect(troughCues).toBe(2);
    expect(game.rules.inventory.count).toBe(2);
    expect(game.recoveryLog).toEqual([]);
  } finally {
    game.dispose();
  }
}, 30000);

it("scores an opposing drain once and gives the same returning token to the defending seat", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    game.start();
    for (let i = 0; i < 400; i++) game.step();
    const id = "base-1";
    expect(game.rules.inventory.get(id).state).toBe("live");
    // Establish the attribution that an earlier qualifying flipper contact
    // would have produced, then exercise the real drain and return machinery.
    game.rules.reducer.suspend(id);
    game.rules.reducer.reactivate(id, { controller: 1, attackEligible: true });
    const body = game.getBallBodies().find((entry) => entry.id === id)!.body;
    const frame = cornerFrame(2);
    body.setTranslation(cornerPoint(frame, 0, 0, 0.05), true);
    body.setLinvel(
      { x: -frame.normal.x, y: -frame.normal.y, z: -frame.normal.z },
      true,
    );
    for (
      let i = 0;
      i < 120 && game.rules.inventory.get(id).state === "live";
      i++
    )
      game.step();
    expect(game.rules.inventory.get(id).state).toBe("trough");
    const entries = game.rules.ledger
      .history()
      .filter((entry) => entry.eventId.startsWith(`${id}-`));
    expect(
      entries.map(({ reason, player, points }) => ({ reason, player, points })),
    ).toEqual([
      { reason: "drain", player: 2, points: -1000 },
      { reason: "attack", player: 1, points: 2000 },
    ]);
    expect(entries[0].eventId).toBe(entries[1].eventId);
    for (
      let i = 0;
      i < 4800 && game.rules.inventory.get(id).state !== "live";
      i++
    )
      game.step();
    expect(game.rules.inventory.get(id).state).toBe("live");
    expect(game.rules.reducer.attribution(id)).toEqual({
      controller: 2,
      attackEligible: false,
    });
    expect(
      game.rules.ledger
        .history()
        .filter((entry) => entry.eventId === entries[0].eventId),
    ).toHaveLength(2);
    expect(
      game.getBallBodies().filter((entry) => entry.id === id),
    ).toHaveLength(1);
  } finally {
    game.dispose();
  }
}, 30000);

it("starts charging when Launch remains held as a return reaches the shooter", () => {
  const game = new GameSimulation(2, 1, 144);
  try {
    game.start();
    game.step();
    const ball = game.getBallBodies()[0].body,
      f = cornerFrame(1);
    ball.setTranslation(cornerPoint(f, 0, 0, 0.05), true);
    ball.setLinvel({ x: -f.normal.x, y: -f.normal.y, z: -f.normal.z }, true);
    for (
      let i = 0;
      i < 1800 &&
      !game.isBallFeeding("base-1") &&
      game.rules.match.phase === "running";
      i++
    )
      game.step();
    expect(game.isBallFeeding("base-1")).toBe(true);
    game.setAction(2, "launch", true);
    for (
      let i = 0;
      i < 2000 &&
      game.isBallFeeding("base-1") &&
      game.rules.match.phase === "running";
      i++
    )
      game.step();
    expect(game.rules.inventory.get("base-1").state).toBe("shooter");
    for (let i = 0; i < 50; i++) game.step();
    const before = game.launchCount;
    game.setAction(2, "launch", false);
    for (let i = 0; i < 100 && game.launchCount === before; i++) game.step();
    expect(game.launchCount).toBe(before + 1);
    expect(game.rules.match.phase).toBe("running");
  } finally {
    game.dispose();
  }
}, 30000);

it("keeps an airborne opponent out of a shooter while its return is feeding", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    game.start();
    for (let i = 0; i < 260; i++) game.step();
    const f = cornerFrame(2),
      target = game.getBallBodies().find((ball) => ball.id === "base-1")!.body;
    target.setTranslation(cornerPoint(f, 0, 0, 0.05), true);
    target.setLinvel({ x: -f.normal.x, y: -f.normal.y, z: -f.normal.z }, true);
    for (
      let i = 0;
      i < 2400 &&
      !game.isBallFeeding("base-1") &&
      game.rules.match.phase === "running";
      i++
    )
      game.step();
    expect(game.isBallFeeding("base-1")).toBe(true);
    const lane = game.lanes[1],
      other = game.getBallBodies().find((ball) => ball.id === "base-3")!.body;
    other.setTranslation(cornerPoint(f, 0.47, lane.side * 0.26, 0.12), true);
    other.setLinvel(
      { x: -2 * f.inward.x, y: -2 * f.inward.y, z: -2 * f.inward.z },
      true,
    );
    let entered = false,
      watched = 0,
      replaced = false;
    for (let i = 0; i < 960 && game.rules.match.phase === "running"; i++) {
      game.step();
      // Once the ball drains, the game replaces its body in the trough and
      // the handle held here no longer names a live body; stop watching it.
      replaced ||=
        game.getBallBodies().find((ball) => ball.id === "base-3")?.body
          .handle !== other.handle;
      if (replaced) continue;
      watched++;
      const p = other.translation(),
        d = { x: p.x - f.origin.x, y: p.y - f.origin.y, z: p.z - f.origin.z };
      const u = d.x * f.inward.x + d.y * f.inward.y + d.z * f.inward.z,
        s = d.x * f.right.x + d.y * f.right.y + d.z * f.right.z,
        h = d.x * f.normal.x + d.y * f.normal.y + d.z * f.normal.z;
      if (
        u > 0.05 &&
        u < 0.37 &&
        Math.abs(s - lane.side * 0.26) < 0.03 &&
        h < 0.055
      )
        entered = true;
    }
    expect(entered).toBe(false);
    // Watch the opponent until it is past the lane (about 100 ticks).
    expect(watched).toBeGreaterThan(96);
    expect(game.rules.match.phase).toBe("running");
    expect(game.isBallFeeding("base-1")).toBe(false);
    expect(game.recoveryLog).toEqual([]);
  } finally {
    game.dispose();
  }
}, 30000);

it("can resume a stopped feeder after its shooter obstruction is cleared", () => {
  const game = new GameSimulation(2, 2, 144);
  try {
    game.start();
    for (
      let i = 0;
      i < 2000 &&
      !game.isBallFeeding("base-2") &&
      game.rules.match.phase === "running";
      i++
    )
      game.step();
    expect(game.isBallFeeding("base-2")).toBe(true);
    const blocker = game
      .getBallBodies()
      .find((ball) => ball.id === "base-1")!.body;
    blocker.setTranslation(game.lanes[1].ballPosition(), true);
    blocker.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    let searched = false;
    for (let i = 0; i < 4000 && game.rules.match.phase === "running"; i++) {
      game.step();
      searched ||= game.feederSearchSeats.includes(2);
    }
    expect(game.rules.match.phase).toBe("paused");
    expect(searched).toBe(true);
    expect(game.faultMessage).toContain("feed stopped");
    expect(game.isBallFeeding("base-2")).toBe(true);
    blocker.setTranslation({ x: 0, y: 0.3, z: 0 }, true);
    blocker.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    game.resume();
    for (
      let i = 0;
      i < 2400 &&
      game.isBallFeeding("base-2") &&
      game.rules.match.phase === "running";
      i++
    )
      game.step();
    expect(game.rules.match.phase).toBe("running");
    expect(game.isBallFeeding("base-2")).toBe(false);
    expect(game.feederSearchSeats).toEqual([]);
    expect(game.rules.inventory.count).toBe(2);
  } finally {
    game.dispose();
  }
}, 30000);

it("stays paused with a clear notice when a missed feed needs physical restaging", () => {
  const game = new GameSimulation(2, 2, 144);
  try {
    game.start();
    for (let i = 0; i < 2500 && !game.isBallFeeding("base-2"); i++) game.step();
    const pending = game["pendingFeeds"].get(2)!;
    expect(pending).toBeDefined();
    for (
      let i = 0;
      i < 1000 &&
      pending.controller.phase !== "driving" &&
      !pending.controller.fault;
      i++
    )
      game.step();
    expect(pending.controller.phase).toBe("driving");
    const body = game
      .getBallBodies()
      .find((ball) => ball.id === "base-2")!.body;
    body.setTranslation({ x: 0, y: 0.3, z: 0 }, true);
    body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    for (let i = 0; i < 3000 && game.rules.match.phase === "running"; i++)
      game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(pending.controller.fault).toContain("did not confirm");
    expect(() => game.resume()).not.toThrow();
    expect(game.rules.match.phase).toBe("paused");
    expect(game.faultMessage).toContain("requires physical restaging");
    expect(
      game.getBallBodies().find((ball) => ball.id === "base-2")!.body,
    ).toBe(body);
  } finally {
    game.dispose();
  }
}, 30000);

it("cancels an extra already in the physical feeder at Results", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    game.start();
    for (let i = 0; i < 400; i++) game.step();
    expect(game.rules.inventory.reserveCapture("fixture", "base-1", true)).toBe(
      true,
    );
    const extras = game.rules.inventory.commitCapture("fixture");
    for (const ballId of extras)
      game.rules.shooters.enqueue({
        ballId,
        seat: 2,
        readyTick: game.rules.match.tick,
        reason: "new-multiball",
        controller: 1,
      });
    for (
      let i = 0;
      i < 2400 &&
      !game.isBallFeeding(extras[0]) &&
      game.rules.match.phase === "running";
      i++
    )
      game.step();
    expect(game.isBallFeeding(extras[0])).toBe(true);
    const visibleBody = game
      .getBallBodies()
      .find((ball) => ball.id === extras[0])!.body;
    const resultPosition = visibleBody.translation();
    game.pause();
    while (game.rules.match.tick < MATCH_TICKS)
      game.rules.match.clock.advance();
    game.resume();
    expect(game.rules.match.phase).toBe("results");
    expect(extras.map((id) => game.rules.inventory.get(id).state)).toEqual([
      "retired",
      "retired",
    ]);
    expect(game.rules.shooters.queued(2)).toEqual([]);
    expect(game.isBallFeeding(extras[0])).toBe(false);
    expect(
      game.getBallBodies().find((ball) => ball.id === extras[0])!.body,
    ).toBe(visibleBody);
    expect(visibleBody.translation()).toEqual(resultPosition);
    expect(game.step()).toBe(false);
    expect(visibleBody.translation()).toEqual(resultPosition);
  } finally {
    game.dispose();
  }
}, 30000);

it.each(["step", "abandon"] as const)(
  "freezes a visible extra when Results is reached through %s",
  (boundary) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      game.start();
      for (let i = 0; i < 400; i++) game.step();
      expect(
        game.rules.inventory.reserveCapture("fixture", "base-1", true),
      ).toBe(true);
      const extras = game.rules.inventory.commitCapture("fixture");
      for (const id of extras)
        game.rules.shooters.enqueue({
          ballId: id,
          seat: 2,
          readyTick: game.rules.match.tick,
          reason: "new-multiball",
          controller: 1,
        });
      for (let i = 0; i < 2400 && !game.isBallFeeding(extras[0]); i++)
        game.step();
      expect(game.isBallFeeding(extras[0])).toBe(true);
      const body = game
        .getBallBodies()
        .find((ball) => ball.id === extras[0])!.body;
      if (boundary === "step") {
        // Isolate Results cleanup from watchdogs, which would otherwise see
        // the artificial clock jump as a 180-second physical stall.
        const controller = game["pendingFeeds"].get(2)!.controller;
        vi.spyOn(controller, "beforeStep").mockImplementation(() => {});
        vi.spyOn(controller, "afterStep").mockImplementation(() => {});
        const checks = game as unknown as {
          checkShooters(tick: number): void;
          checkLiveBalls(tick: number): void;
        };
        vi.spyOn(checks, "checkShooters").mockImplementation(() => {});
        vi.spyOn(checks, "checkLiveBalls").mockImplementation(() => {});
      }
      while (
        game.rules.match.tick <
        MATCH_TICKS - (boundary === "step" ? 1 : 0)
      )
        game.rules.match.clock.advance();
      if (boundary === "step") game.step();
      else game.abandon();
      expect(game.rules.match.phase).toBe("results");
      expect(extras.map((id) => game.rules.inventory.get(id).state)).toEqual([
        "retired",
        "retired",
      ]);
      expect(game.isBallFeeding(extras[0])).toBe(false);
      expect(
        game.getBallBodies().find((ball) => ball.id === extras[0])!.body,
      ).toBe(body);
      const position = body.translation();
      expect(game.step()).toBe(false);
      expect(body.translation()).toEqual(position);
    } finally {
      game.dispose();
    }
  },
  30000,
);

it("finishes a faulted feeder tick and preserves another ball's drain before resume", () => {
  const game = new GameSimulation(2, 2, 144);
  try {
    game.start();
    for (let i = 0; i < 2000 && !game.isBallFeeding("base-2"); i++) game.step();
    expect(game.isBallFeeding("base-2")).toBe(true);
    const controller = game["pendingFeeds"].get(2)!.controller;
    const ball = game
      .getBallBodies()
      .find((entry) => entry.id === "base-1")!.body;
    const frame = cornerFrame(1);
    ball.setTranslation(cornerPoint(frame, -0.0175, 0, 0.03), true);
    ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    const after = controller.afterStep.bind(controller);
    let calls = 0;
    controller.afterStep = (world) => {
      after(world);
      if (++calls === 2) {
        // Simulate a drain crossing on the exact microstep that faults.
        ball.setTranslation(cornerPoint(frame, -0.0175, 0, -0.03), true);
        controller.cancel();
      }
    };
    const checks = game as unknown as {
      checkShooters(tick: number): void;
      checkLiveBalls(tick: number): void;
    };
    const checkShooters = vi.spyOn(checks, "checkShooters");
    const checkLiveBalls = vi.spyOn(checks, "checkLiveBalls");
    const tick = game.rules.match.tick;
    game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(game.rules.match.tick).toBe(tick + 1);
    expect(game.rules.inventory.get("base-1").state).toBe("trough");
    expect(checkShooters).toHaveBeenCalledOnce();
    expect(checkLiveBalls).toHaveBeenCalledOnce();
    expect(
      game.rules.shooters.queued(2).filter((s) => s.ballId === "base-1"),
    ).toHaveLength(1);
    game.resume();
    expect(() => game.step()).not.toThrow();
    expect(game.rules.match.phase).toBe("running");
  } finally {
    game.dispose();
  }
}, 30000);

it("does not restart a stopped feeder when Resume is invalid", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    game.start();
    for (let i = 0; i < 350; i++) game.step();
    const frame = cornerFrame(2);
    const ball = game
      .getBallBodies()
      .find((entry) => entry.id === "base-1")!.body;
    ball.setTranslation(cornerPoint(frame, 0, 0, 0.05), true);
    ball.setLinvel(
      { x: -frame.normal.x, y: -frame.normal.y, z: -frame.normal.z },
      true,
    );
    for (let i = 0; i < 2000 && !game.isBallFeeding("base-1"); i++) game.step();
    const controller = game["pendingFeeds"].get(2)!.controller;
    controller.cancel();
    game.abandon();
    expect(() => game.resume()).toThrow("Match is not paused");
    expect(controller.phase).toBe("fault");
  } finally {
    game.dispose();
  }
}, 30000);

it("completes every feeder callback when one of two concurrent feeds faults", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    game.start();
    for (let i = 0; i < 400; i++) game.step();
    for (const [seat, id] of [
      [1, "base-1"],
      [2, "base-2"],
    ] as const) {
      const frame = cornerFrame(seat);
      const body = game.getBallBodies().find((entry) => entry.id === id)!.body;
      body.setTranslation(cornerPoint(frame, 0, 0, 0.05), true);
      body.setLinvel(
        { x: -frame.normal.x, y: -frame.normal.y, z: -frame.normal.z },
        true,
      );
    }
    for (let i = 0; i < 2400 && game["pendingFeeds"].size < 2; i++) game.step();
    expect([...game["pendingFeeds"].keys()].sort()).toEqual([1, 2]);
    const first = game["pendingFeeds"].get(1)!.controller;
    const second = game["pendingFeeds"].get(2)!.controller;
    const after = first.afterStep.bind(first);
    let calls = 0;
    first.afterStep = (world) => {
      after(world);
      if (++calls === 2) first.cancel();
    };
    const secondAfter = second.afterStep.bind(second);
    let secondCalls = 0;
    second.afterStep = (world) => {
      secondAfter(world);
      if (++secondCalls === 2) second.cancel();
    };
    game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(second.replayState().awaitingStep).toBe(false);
    expect(game.faultMessage).toContain("Shooter 1 feed stopped");
    expect(game.faultMessage).toContain("Shooter 2 feed stopped");
    game.resume();
    expect(() => game.step()).not.toThrow();
    expect(first.fault).toBeNull();
    expect(second.fault).toBeNull();
  } finally {
    game.dispose();
  }
}, 30000);

it("removes a drained extra only after its physical body is covered", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    game.start();
    for (let i = 0; i < 400; i++) game.step();
    expect(game.rules.inventory.reserveCapture("fixture", "base-1", true)).toBe(
      true,
    );
    const [extra] = game.rules.inventory.commitCapture("fixture");
    game.rules.shooters.enqueue({
      ballId: extra,
      seat: 2,
      readyTick: game.rules.match.tick,
      reason: "new-multiball",
      controller: 1,
    });
    for (
      let i = 0;
      i < 4000 && game.rules.inventory.get(extra).state !== "live";
      i++
    )
      game.step();
    expect(game.rules.inventory.get(extra).state).toBe("live");
    const body = game.getBallBodies().find((entry) => entry.id === extra)!.body;
    let removedWhileHidden = false;
    const removeBody = game.world.removeRigidBody.bind(game.world);
    vi.spyOn(game.world, "removeRigidBody").mockImplementation((candidate) => {
      if (candidate.handle === body.handle)
        removedWhileHidden = hiddenBelowPlayfield(candidate);
      removeBody(candidate);
    });
    const frame = cornerFrame(1);
    body.setTranslation(cornerPoint(frame, 0, 0, 0.05), true);
    body.setLinvel(
      { x: -frame.normal.x, y: -frame.normal.y, z: -frame.normal.z },
      true,
    );
    for (
      let i = 0;
      i < 120 && game.rules.inventory.get(extra).state !== "retired";
      i++
    )
      game.step();
    expect(game.rules.inventory.get(extra).state).toBe("retired");
    expect(game.getBallBodies().some((entry) => entry.id === extra)).toBe(true);
    for (let i = 0; i < 1200 && body.isValid(); i++) {
      game.step();
    }
    expect(body.isValid()).toBe(false);
    expect(removedWhileHidden).toBe(true);
    expect(game.getBallBodies().some((entry) => entry.id === extra)).toBe(
      false,
    );
  } finally {
    game.dispose();
  }
}, 30000);
