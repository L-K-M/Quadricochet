import { beforeAll, expect, it, vi } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { ServiceTrayControllerLab } from "../src/physics/service-tray-controller-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([false, true])(
  "handles a claimed primary-service startup failure after movement=%s",
  (moved) => {
    const game = new GameSimulation(1, 1, 144, 0, 4, true);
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
      const tick = game.rules.match.tick;
      const retired = game["retireForService"]("base-1", 1);
      expect(retired.held).toBe(false);
      game.rules.recover("base-1", 1, tick);
      expect(game["serviceWaiting"].get("base-1")).toBe(1);
      const staged = game["balls"].get("base-1")!.physics.body;
      const striker = game.serviceTrays[0].pusher.body;
      const parked = striker.translation();
      const withinParkingTolerance = {
        x: parked.x + 0.000005,
        y: parked.y,
        z: parked.z,
      };
      striker.setTranslation(withinParkingTolerance, true);
      striker.setNextKinematicTranslation(withinParkingTolerance);
      const original = ServiceTrayControllerLab.prototype.begin;
      const spy = vi
        .spyOn(ServiceTrayControllerLab.prototype, "begin")
        .mockImplementationOnce(function (
          this: ServiceTrayControllerLab,
          ball,
          startTick,
        ) {
          original.call(this, ball, startTick);
          if (moved) {
            this.beforeStep(game.world.timestep, startTick, [ball]);
            game.world.step();
            this.afterStep();
          }
          throw new Error("simulated service startup failure");
        });
      try {
        let failure: unknown;
        for (
          let i = 0;
          i < 600 && !failure && game.rules.match.phase === "running";
          i++
        )
          try {
            game.step();
          } catch (error) {
            failure = error;
          }
        expect(staged.isValid()).toBe(true);
        expect(game["balls"].get("base-1")!.physics.body).toBe(staged);
        if (moved) {
          expect(game.rules.match.phase).toBe("paused");
          expect(game["pendingServices"].get(1)?.controller.fault).toBeTruthy();
          expect(game.feeds[0].reservationKind).toBe("service");
          expect(game.rules.shooters.replayState().reservations[0]).toBe(
            "base-1",
          );
        } else {
          expect((failure as Error)?.message).toBe(
            "simulated service startup failure",
          );
          expect(game.feeds[0].reservationKind).toBeNull();
          expect(game.serviceTrays[0].pusher.phase).toBe("parked");
          expect(game.rules.shooters.replayState().reservations[0]).toBeNull();
        }
      } finally {
        spy.mockRestore();
      }
      if (moved) {
        game.resume();
        expect(game.rules.match.phase).toBe("paused");
        expect(game.faultMessage).toContain("moved during");
        expect(game["pendingServices"].has(1)).toBe(true);
        expect(game.feeds[0].reservationKind).toBe("service");
      } else {
        for (let i = 0; i < 600 && !game["pendingServices"].has(1); i++)
          game.step();
        expect(game["pendingServices"].has(1)).toBe(true);
      }
    } finally {
      game.dispose();
    }
  },
  30000,
);

it.each(
  ([1, 2, 3, 4] as const).flatMap((seat) =>
    [false, true].map((curb) => [seat, curb] as const),
  ),
)(
  "requeues a searched ball in visible tray %s and serves its same token (curb=%s)",
  (seat, curb) => {
    const game = new GameSimulation(1, 1, 144, 0, 4, true, false, curb);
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
      const original = game["balls"].get("base-1")!.physics.body;
      // Simulate a previously qualified opposing-flipper contact; the
      // subsequent recovery must preserve both fields through the launcher.
      game.rules.reducer.suspend("base-1");
      game.rules.reducer.reactivate("base-1", {
        controller: 3,
        attackEligible: true,
      });
      const attribution = game.rules.reducer.attribution("base-1");
      original.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
      const stuck = {
        x: seat === 1 || seat === 4 ? -0.2 : 0.2,
        y: 0.34,
        z: seat <= 2 ? -0.1 : 0.1,
      };
      original.setTranslation(stuck, true);
      original.setNextKinematicTranslation(stuck);
      for (let i = 0; i < 4200 && game.rules.match.phase === "running"; i++)
        game.step();
      expect(game.rules.match.phase).toBe("paused");
      expect(game.recoveryLog.at(-1)?.ballId).toBe("base-1");
      expect(original.isValid()).toBe(false);
      const staged = game["balls"].get("base-1")!;
      expect(staged.physics.body.isValid()).toBe(true);
      const p = staged.physics.body.translation(),
        start = game.serviceTrays[seat - 1].ballStart;
      expect(
        Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z),
      ).toBeLessThan(0.001);
      expect(game.rules.shooters.next(seat)).toMatchObject({
        ballId: "base-1",
        reason: "recovery",
        attribution,
      });
      const launches = game.launchCount;
      game.resume();
      for (
        let i = 0;
        i < 3500 &&
        game.rules.match.phase === "running" &&
        game.launchCount === launches;
        i++
      )
        game.step();
      expect(game.faultMessage).toBeNull();
      expect(game.launchCount).toBe(launches + 1);
      expect(game.rules.reducer.attribution("base-1")).toEqual(attribution);
      expect(game["balls"].get("base-1")!.physics.body).toBe(
        staged.physics.body,
      );
      if (seat === 2) {
        const body = staged.physics.body,
          bumper = game.bumpers[0],
          score = game.rules.ledger.score(3);
        body.setTranslation(
          {
            x: bumper.center.x + 0.049,
            y: bumper.center.y,
            z: bumper.center.z,
          },
          true,
        );
        body.setLinvel({ x: -0.5, y: 0, z: 0 }, true);
        for (
          let i = 0;
          i < 120 &&
          game.rules.ledger.score(3) === score &&
          game.rules.match.phase === "running";
          i++
        )
          game.step();
        expect(game.rules.ledger.score(3)).toBeGreaterThan(score);
      }
    } finally {
      game.dispose();
    }
  },
  30000,
);

it("selects another service tray when the preferred tray contains a ball", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true);
  try {
    const blocking = game["balls"].get("base-2")!.physics.body;
    const location = game.serviceTrays[0].ballStart;
    blocking.setTranslation(location, true);
    expect(game["selectServiceSeat"](1, "base-1")).toBe(2);
    const original = game["balls"].get("base-1")!;
    game.world.removeRigidBody(original.physics.body);
    game["balls"].delete("base-1");
    expect(game["stageServiceBall"]("base-1", 2)).toBe(true);
    expect(game["serviceWaiting"].get("base-1")).toBe(2);
    expect(blocking.isValid()).toBe(true);
    const p = blocking.translation(),
      q = game["balls"].get("base-1")!.physics.body.translation();
    expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)).toBeGreaterThan(0.04);
  } finally {
    game.dispose();
  }
});

it("does not spawn into the predicted path of a fast approaching ball", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true);
  try {
    const blocker = game["balls"].get("base-2")!.physics.body;
    const p = game.serviceTrays[0].ballStart;
    blocker.setTranslation({ x: p.x + 0.6, y: p.y, z: p.z }, true);
    blocker.setLinvel({ x: -4, y: 0, z: 0 }, true);
    expect(game["serviceTrayAvailable"](1, "base-1")).toBe(false);
    expect(game["selectServiceSeat"](1, "base-1")).not.toBe(1);
  } finally {
    game.dispose();
  }
});

it("keeps a recovered source visible until another service tray becomes free", () => {
  const game = new GameSimulation(1, 1, 144, 0, 4, true);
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
    const original = game["balls"].get("base-1")!.physics.body;
    original.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    original.setTranslation({ x: -0.2, y: 0.34, z: -0.1 }, true);
    original.setNextKinematicTranslation({ x: -0.2, y: 0.34, z: -0.1 });
    for (const seat of [1, 2, 3, 4] as const)
      game["serviceWaiting"].set(`occupied-${seat}`, seat);
    for (let i = 0; i < 4200 && game.rules.match.phase === "running"; i++)
      game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(game["balls"].get("base-1")!.physics.body).toBe(original);
    expect(original.isValid()).toBe(true);
    expect(game.faultMessage).toContain("waiting for an open service tray");
    game["serviceWaiting"].delete("occupied-2");
    game.resume();
    game.step();
    expect(original.isValid()).toBe(false);
    expect(game["balls"].get("base-1")?.physics.body.isValid()).toBe(true);
    expect(game["serviceWaiting"].get("base-1")).toBe(2);
    expect(game.rules.shooters.next(2)).toMatchObject({
      ballId: "base-1",
      reason: "recovery",
    });
  } finally {
    game.dispose();
  }
}, 30000);

it("recovers a stalled feeder token to another visible tray and safely clears the old mechanism", () => {
  const game = new GameSimulation(2, 2, 144, 0, 4, true);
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
    const old = game["balls"].get("base-2")!.physics.body;
    const blocker = game["balls"].get("base-1")!.physics.body;
    blocker.setTranslation(game.lanes[1].ballPosition(), true);
    blocker.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    let searched = false;
    for (let i = 0; i < 4000 && game.rules.match.phase === "running"; i++) {
      game.step();
      searched ||= game.feederSearchSeats.includes(2);
    }
    expect(searched).toBe(true);
    expect(game.rules.match.phase).toBe("paused");
    expect(old.isValid()).toBe(false);
    expect(game.recoveryLog.at(-1)).toMatchObject({
      ballId: "base-2",
      feature: "feed-2",
    });
    const replacement = game["balls"].get("base-2")!;
    expect(replacement.physics.body.isValid()).toBe(true);
    expect(game["serviceWaiting"].get("base-2")).toBe(1);
    expect(game.rules.shooters.next(1)).toMatchObject({
      ballId: "base-2",
      reason: "recovery",
    });
    expect(game.feeds[1].reservationKind).toBe("feed");
    blocker.setTranslation({ x: 0, y: 0.3, z: 0 }, true);
    blocker.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    game.resume();
    const launches = game.launchCount;
    for (
      let i = 0;
      i < 6000 &&
      game.rules.match.phase === "running" &&
      game.launchCount === launches;
      i++
    )
      game.step();
    expect(game.faultMessage).toBeNull();
    expect(game.feeds[1].reservationKind).toBeNull();
    expect(game.launchCount).toBe(launches + 1);
    expect(game["balls"].get("base-2")!.physics.body).toBe(
      replacement.physics.body,
    );
  } finally {
    game.dispose();
  }
}, 30000);

it("searches and requeues a displaced waiting service ball instead of stalling silently", () => {
  const game = new GameSimulation(1, 1, 144, 0, 4, true);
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
    const original = game["balls"].get("base-1")!.physics.body;
    original.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    original.setTranslation({ x: -0.2, y: 0.34, z: -0.1 }, true);
    original.setNextKinematicTranslation({ x: -0.2, y: 0.34, z: -0.1 });
    for (let i = 0; i < 4200 && game.rules.match.phase === "running"; i++)
      game.step();
    expect(game.rules.match.phase).toBe("paused");
    const displaced = game["balls"].get("base-1")!.physics.body;
    const start = game.serviceTrays[0].ballStart;
    displaced.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    const elevated = { x: start.x, y: start.y + 0.12, z: start.z };
    displaced.setTranslation(elevated, true);
    displaced.setNextKinematicTranslation(elevated);
    game.resume();
    let searched = false;
    for (let i = 0; i < 4000 && game.rules.match.phase === "running"; i++) {
      game.step();
      searched ||= game.feederSearchSeats.includes(1);
    }
    expect(searched).toBe(true);
    expect(game.rules.match.phase).toBe("paused");
    expect(displaced.isValid()).toBe(false);
    expect(game.recoveryLog.at(-1)).toMatchObject({
      ballId: "base-1",
      feature: "service-1",
    });
    expect(game["serviceWaiting"].get("base-1")).toBe(2);
    expect(game["balls"].get("base-1")!.physics.body.isValid()).toBe(true);
  } finally {
    game.dispose();
  }
}, 30000);

it("searches a ready service ball whose shooter remains blocked", () => {
  const game = new GameSimulation(1, 2, 144, 0, 4, true);
  try {
    game.start();
    for (
      let i = 0;
      i < 3500 &&
      !(
        game.rules.inventory.get("base-1").state === "live" &&
        game.rules.inventory.get("base-2").state === "live" &&
        game["balls"].get("base-1")?.lane === null &&
        game["balls"].get("base-2")?.lane === null
      );
      i++
    )
      game.step();
    expect(game.rules.inventory.get("base-1").state).toBe("live");
    expect(game.rules.inventory.get("base-2").state).toBe("live");
    const stuck = game["balls"].get("base-1")!.physics.body;
    stuck.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    stuck.setTranslation({ x: -0.2, y: 0.34, z: -0.1 }, true);
    stuck.setNextKinematicTranslation({ x: -0.2, y: 0.34, z: -0.1 });
    for (let i = 0; i < 4200 && game.rules.match.phase === "running"; i++)
      game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(game["serviceWaiting"].get("base-1")).toBe(1);
    const blocker = game["balls"].get("base-2")!;
    blocker.physics.body.setBodyType(
      RAPIER.RigidBodyType.KinematicPositionBased,
      true,
    );
    blocker.physics.body.setTranslation(game.lanes[0].ballPosition(), true);
    blocker.physics.body.setNextKinematicTranslation(
      game.lanes[0].ballPosition(),
    );
    blocker.lane = 1;
    blocker.launched = false;
    game.resume();
    let searched = false;
    for (let i = 0; i < 4000 && game.rules.match.phase === "running"; i++) {
      game.step();
      searched ||= game.feederSearchSeats.includes(1);
    }
    expect(searched).toBe(true);
    expect(game.rules.match.phase).toBe("paused");
    expect(game.recoveryLog.at(-1)).toMatchObject({
      ballId: "base-1",
      feature: "service-1",
    });
    expect(game["serviceWaiting"].get("base-1")).toBe(2);
  } finally {
    game.dispose();
  }
}, 30000);

it("holds a jammed feeder token and its lease while all service trays are busy", () => {
  const game = new GameSimulation(2, 2, 144, 0, 4, true);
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
    const original = game["balls"].get("base-2")!.physics.body;
    const blocker = game["balls"].get("base-1")!.physics.body;
    blocker.setTranslation(game.lanes[1].ballPosition(), true);
    blocker.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    blocker.setNextKinematicTranslation(game.lanes[1].ballPosition());
    for (const seat of [1, 2, 3, 4] as const)
      game["serviceWaiting"].set(`occupied-${seat}`, seat);
    for (let i = 0; i < 4000 && game.rules.match.phase === "running"; i++)
      game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(original.isValid()).toBe(true);
    expect(game["pendingServiceSources"].has("base-2")).toBe(true);
    expect(game.feeds[1].reservationKind).toBe("feed");
    game["searches"].delete("base-1");
    game.resume();
    for (let i = 0; i < 100; i++) game.step();
    expect(game.rules.match.phase).toBe("running");
    expect(original.isValid()).toBe(true);
    expect(game.feeds[1].reservationKind).toBe("feed");
    game["serviceWaiting"].delete("occupied-1");
    blocker.setTranslation({ x: 0, y: 0.3, z: 0 }, true);
    blocker.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    game.step();
    expect(original.isValid()).toBe(false);
    expect(game["serviceWaiting"].get("base-2")).toBe(1);
    expect(game["pendingServiceSources"].has("base-2")).toBe(false);
    for (
      let i = 0;
      i < 2000 &&
      game.feeds[1].reservationKind !== null &&
      game.rules.match.phase === "running";
      i++
    )
      game.step();
    expect(game.rules.match.phase).toBe("running");
    expect(game.feeds[1].reservationKind).toBeNull();
  } finally {
    game.dispose();
  }
}, 30000);

it("resumes a faulted clearance without retiring the replacement service body", () => {
  const game = new GameSimulation(2, 2, 144, 0, 4, true);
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
    const pending = game["pendingFeeds"].get(2)!;
    pending.controller.cancel();
    game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(pending.controller.phase).toBe("clearing");
    const replacement = game["balls"].get("base-2")!.physics.body;
    pending.controller.cancel();
    expect(pending.controller.fault).toBeTruthy();
    expect(() => game.resume()).not.toThrow();
    expect(pending.controller.phase).toBe("clearing");
    pending.controller.cancel();
    game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(game["balls"].get("base-2")!.physics.body).toBe(replacement);
    expect(() => game.resume()).not.toThrow();
    game.step();
    expect(game.rules.match.phase).toBe("running");
    expect(game["balls"].get("base-2")!.physics.body).toBe(replacement);
    expect(replacement.isValid()).toBe(true);
  } finally {
    game.dispose();
  }
}, 30000);

it("keeps distinct clearance owners when a replacement service transaction also faults", () => {
  const game = new GameSimulation(2, 2, 144, 0, 4, true);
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
    const old = game["pendingFeeds"].get(2)!.controller;
    for (
      let i = 0;
      i < 1000 &&
      game.feeds[1].gate.openness < 0.8 &&
      game.rules.match.phase === "running";
      i++
    )
      game.step();
    expect(game.feeds[1].gate.openness).toBeGreaterThan(0.8);
    old.cancel();
    game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(old.phase).toBe("clearing");
    const hold = vi.spyOn(game.feeds[1].gate, "step").mockReturnValue(false);
    game.resume();
    for (
      let i = 0;
      i < 1000 &&
      !game["pendingServices"].has(1) &&
      game.rules.match.phase === "running";
      i++
    )
      game.step();
    const next = game["pendingServices"].get(1)!.controller;
    expect(next).toBeDefined();
    expect(game["pendingFeeds"].get(2)?.controller).toBe(old);
    for (const seat of [3, 4] as const)
      game["serviceWaiting"].set(`occupied-${seat}`, seat);
    old.cancel();
    next.cancel();
    game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(game["pendingSourceControllers"].get("base-2")).toBe(next);
    const held = game["balls"].get("base-2")!.physics.body;
    game.resume();
    for (let i = 0; i < 20; i++) game.step();
    expect(game.rules.match.phase).toBe("running");
    expect(held.isValid()).toBe(true);
    game["serviceWaiting"].delete("occupied-3");
    game.step();
    expect(held.isValid()).toBe(false);
    expect(game["pendingSourceControllers"].has("base-2")).toBe(false);
    expect(game["serviceWaiting"].get("base-2")).toBe(3);
    expect(old.phase).toBe("clearing");
    expect(next.phase).toBe("clearing");
    hold.mockRestore();
    for (
      let i = 0;
      i < 3000 &&
      game.rules.match.phase === "running" &&
      (game.feeds[0].reservationKind !== null ||
        game.feeds[1].reservationKind !== null);
      i++
    )
      game.step();
    expect(game.rules.match.phase).toBe("running");
    expect(game.feeds[0].reservationKind).toBeNull();
    expect(game.feeds[1].reservationKind).toBeNull();
  } finally {
    game.dispose();
  }
}, 30000);
