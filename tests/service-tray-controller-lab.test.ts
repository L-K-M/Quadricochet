import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceTrayLab } from "../src/physics/service-tray-lab";
import { ServiceTrayControllerLab } from "../src/physics/service-tray-controller-lab";
import { ShooterFeedControllerLab } from "../src/physics/shooter-feed-controller-lab";
import { cornerFrame } from "../src/table/corners";
import { physicalOverlap } from "./helpers/physical-overlap";

beforeAll(async () => {
  await RAPIER.init();
});

it("rejects nonfinite target motion before reserving either service actuator", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    const ball = {
      id: "invalid",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    ball.body.setLinvel({ x: NaN, y: 0, z: 0 }, true);
    expect(() => new ServiceTrayControllerLab(tray).begin(ball, 0)).toThrow(
      /not safely staged/,
    );
    expect(tray.feed.reservationKind).toBeNull();
    ball.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    ball.body.setTranslation(tray.feed.ballStart, true);
    ball.body.setAngvel({ x: 0, y: NaN, z: 0 }, true);
    const feed = new ShooterFeedControllerLab(
      tray.feed,
      1,
      tray.lane.plunger.body.collider(0),
    );
    expect(() => feed.begin(ball, 0)).toThrow(/not staged/);
    expect(tray.feed.reservationKind).toBeNull();
    game.world.removeRigidBody(ball.body);
    expect(() => new ServiceTrayControllerLab(tray).begin(ball, 0)).toThrow(
      /not safely staged/,
    );
    expect(() => feed.begin(ball, 0)).toThrow(/not staged/);
    expect(tray.feed.reservationKind).toBeNull();
  } finally {
    game.dispose();
  }
});

it.each([1, 2, 3, 4] as const)(
  "physically sequences a service recovery at corner %s",
  (player) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const tray = new ServiceTrayLab(
        game.world,
        player,
        game.feeds[player - 1],
        game.lanes[player - 1],
      );
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const ball = {
        id: "service",
        ...spawnSteelBall(game.world, tray.ballStart),
      };
      for (let i = 0; i < 200; i++) game.world.step();
      const controller = new ServiceTrayControllerLab(tray);
      controller.begin(ball, 0);
      for (
        let i = 0;
        i < 14000 && controller.phase !== "done" && !controller.fault;
        i++
      ) {
        controller.beforeStep(
          game.world.timestep,
          Math.floor(i / game.microsteps),
          [ball],
        );
        game.lanes[player - 1].plunger.step();
        game.world.step();
        controller.afterStep();
      }
      if (process.env.SERVICE_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            phase: controller.phase,
            fault: controller.fault,
            position: ball.body.translation(),
            velocity: ball.body.linvel(),
            pusher: tray.pusher.phase,
            gate: tray.gate.openness,
            entry: tray.entryGate.openness,
            stop: tray.stop.openness,
          }) + "\n",
        );
      expect(controller.fault).toBeNull();
      expect(controller.phase).toBe("done");
      expect(ball.body.isValid()).toBe(true);
      expect(tray.gate.openness).toBeLessThan(0.001);
      expect(tray.entryGate.openness).toBeLessThan(0.001);
      expect(tray.stop.openness).toBeLessThan(0.001);
    } finally {
      game.dispose();
    }
  },
  30000,
);

it("waits for a blocked shooter and resumes the same service ball", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    const blocker = {
      id: "blocker",
      ...spawnSteelBall(game.world, game.lanes[0].ballPosition()),
    };
    blocker.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    for (let i = 0; i < 200; i++) game.world.step();
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(ball, 0);
    const initial = tray.pusher.body.translation();
    for (let i = 0; i < 400; i++) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [ball, blocker],
      );
      game.world.step();
      controller.afterStep();
    }
    expect(controller.phase).toBe("staging");
    expect(tray.pusher.body.translation()).toEqual(initial);
    game.world.removeRigidBody(blocker.body);
    for (
      let i = 400;
      i < 16000 && controller.phase !== "done" && !controller.fault;
      i++
    ) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [ball],
      );
      game.lanes[0].plunger.step();
      game.world.step();
      controller.afterStep();
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("done");
    expect(ball.body.isValid()).toBe(true);
  } finally {
    game.dispose();
  }
}, 30000);

it("sequences four service transactions concurrently without replacing bodies", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const trays = ([1, 2, 3, 4] as const).map(
      (player) =>
        new ServiceTrayLab(
          game.world,
          player,
          game.feeds[player - 1],
          game.lanes[player - 1],
        ),
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const balls = trays.map((tray, i) => ({
      id: `service-${i + 1}`,
      ...spawnSteelBall(game.world, tray.ballStart),
    }));
    const moving = trays.flatMap((tray, i) => [
      tray.gate.collider,
      tray.entryGate.collider,
      tray.stop.collider,
      tray.pusher.collider,
      game.feeds[i].gate.collider,
      game.feeds[i].pusher.collider,
    ]);
    const solids: RAPIER.Collider[] = [];
    game.world.forEachCollider((collider) => {
      if (!collider.isSensor() && !collider.parent()?.isDynamic())
        solids.push(collider);
    });
    const contacts = new Map<string, object>();
    for (let i = 0; i < 200; i++) game.world.step();
    const controllers = trays.map((tray, i) => {
      const controller = new ServiceTrayControllerLab(tray);
      controller.begin(balls[i], 0);
      return controller;
    });
    for (
      let i = 0;
      i < 20000 &&
      controllers.some((c) => c.phase !== "done") &&
      controllers.every((c) => !c.fault);
      i++
    ) {
      for (const controller of controllers)
        controller.beforeStep(
          game.world.timestep,
          Math.floor(i / game.microsteps),
          balls,
        );
      for (const lane of game.lanes) lane.plunger.step();
      game.world.step();
      for (const controller of controllers) controller.afterStep();
      if (i % 4 === 0)
        for (const [index, part] of moving.entries())
          for (const other of solids) {
            if (part.handle === other.handle) continue;
            if (physicalOverlap(part, other)) {
              const key = `${index}:${other.handle}`;
              if (!contacts.has(key))
                contacts.set(key, {
                  index,
                  step: i,
                  other: other.translation(),
                });
            }
          }
    }
    if (process.env.SERVICE_TRACE)
      process.stderr.write(
        JSON.stringify(
          controllers.map((c) => ({ phase: c.phase, fault: c.fault })),
        ) + "\n",
      );
    expect(controllers.map((controller) => controller.fault)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(controllers.every((controller) => controller.phase === "done")).toBe(
      true,
    );
    expect([...contacts.values()]).toEqual([]);
    expect(balls.every(({ body }) => body.isValid())).toBe(true);
  } finally {
    game.dispose();
  }
}, 30000);

it("requests search and then faults without moving into a persistent obstruction", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    const blocker = {
      id: "blocker",
      ...spawnSteelBall(game.world, game.lanes[0].ballPosition()),
    };
    blocker.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    for (let i = 0; i < 200; i++) game.world.step();
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(ball, 0);
    const before = tray.pusher.body.translation();
    let searched = false;
    for (let i = 0; i < 16000 && !controller.fault; i++) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [ball, blocker],
      );
      game.world.step();
      controller.afterStep();
      searched ||= controller.searchRequested;
    }
    expect(searched).toBe(true);
    expect(controller.fault).toBe("Service transfer did not make progress");
    expect(tray.pusher.body.translation()).toEqual(before);
    expect(ball.body.isValid()).toBe(true);
  } finally {
    game.dispose();
  }
}, 30000);

it("stops the transaction if its target identity changes", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    const replacement = {
      id: "service",
      ...spawnSteelBall(game.world, { x: 0, y: 0.3, z: 0 }),
    };
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(ball, 0);
    controller.beforeStep(game.world.timestep, 0, [replacement]);
    expect(controller.phase).toBe("fault");
    expect(controller.fault).toContain("changed or disappeared");
  } finally {
    game.dispose();
  }
});

it("rejects a foreign-world ball even when Rapier reuses its handles", () => {
  const first = new GameSimulation(null, 4, 144),
    second = new GameSimulation(null, 4, 144);
  try {
    const a = new ServiceTrayLab(
      first.world,
      1,
      first.feeds[0],
      first.lanes[0],
    );
    const b = new ServiceTrayLab(
      second.world,
      1,
      second.feeds[0],
      second.lanes[0],
    );
    const local = {
      id: "service",
      ...spawnSteelBall(first.world, a.ballStart),
    };
    const foreign = {
      id: "service",
      ...spawnSteelBall(second.world, b.ballStart),
    };
    expect(local.body.handle).toBe(foreign.body.handle);
    expect(local.collider.handle).toBe(foreign.collider.handle);
    const controller = new ServiceTrayControllerLab(a);
    expect(() => controller.begin(foreign, 0)).toThrow("not safely staged");
    controller.begin(local, 0);
    controller.beforeStep(first.world.timestep, 0, [foreign]);
    expect(controller.fault).toContain("changed or disappeared");
  } finally {
    first.dispose();
    second.dispose();
  }
});

it("rejects a service transaction while the downstream feeder is open", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    tray.feed.gate.requestOpen(true);
    for (let i = 0; i < 200; i++) {
      tray.feed.gate.step(game.world.timestep, []);
      game.world.step();
    }
    expect(tray.feed.gate.openness).toBeGreaterThan(0.999);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    const controller = new ServiceTrayControllerLab(tray);
    expect(() => controller.begin(ball, 0)).toThrow("not safely staged");
    expect(tray.feed.reservationKind).toBeNull();
  } finally {
    game.dispose();
  }
});

it("keeps the feed reserved across cancellation and safely retries the same ball", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    for (let i = 0; i < 200; i++) game.world.step();
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(ball, 0);
    let i = 0;
    for (
      ;
      i < 8000 && controller.phase !== "closing" && !controller.fault;
      i++
    ) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [ball],
      );
      game.world.step();
      controller.afterStep();
    }
    expect(controller.phase).toBe("closing");
    controller.cancel();
    expect(tray.feed.reservationKind).toBe("service");
    const competing = new ShooterFeedControllerLab(
      tray.feed,
      1,
      game.lanes[0].plunger.body.collider(0),
    );
    expect(() =>
      competing.begin(ball, Math.floor(i / game.microsteps)),
    ).toThrow("reserved");
    const tick = Math.floor(i / game.microsteps);
    controller.retry(tick);
    for (
      let j = 0;
      j < 12000 && controller.phase !== "done" && !controller.fault;
      j++
    ) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor((i + j) / game.microsteps),
        [ball],
      );
      game.lanes[0].plunger.step();
      game.world.step();
      controller.afterStep();
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("done");
    expect(tray.feed.reservationKind).toBeNull();
  } finally {
    game.dispose();
  }
}, 30000);

it("rejects excess microsteps and tick jumps instead of bypassing the watchdog", () => {
  for (const jump of [false, true]) {
    const game = new GameSimulation(null, 4, 144);
    try {
      const tray = new ServiceTrayLab(
        game.world,
        1,
        game.feeds[0],
        game.lanes[0],
      );
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const ball = {
        id: "service",
        ...spawnSteelBall(game.world, tray.ballStart),
      };
      const controller = new ServiceTrayControllerLab(tray);
      controller.begin(ball, 0);
      if (!jump)
        for (let i = 0; i < game.microsteps; i++) {
          controller.beforeStep(game.world.timestep, 0, [ball]);
          game.world.step();
          controller.afterStep();
        }
      expect(() =>
        controller.beforeStep(game.world.timestep, jump ? 2 : 0, [ball]),
      ).toThrow("Invalid service step");
      expect(controller.phase).toBe("fault");
    } finally {
      game.dispose();
    }
  }
});

it("preserves the microstep budget across cancel and retry", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(ball, 0);
    for (let i = 0; i < game.microsteps; i++) {
      controller.beforeStep(game.world.timestep, 0, [ball]);
      game.world.step();
      controller.afterStep();
    }
    controller.cancel();
    expect(() => controller.retry(0)).not.toThrow();
    expect(() => controller.beforeStep(game.world.timestep, 0, [ball])).toThrow(
      "Invalid service step",
    );
    expect(controller.phase).toBe("fault");
    expect(() => controller.retry(-1)).toThrow("Invalid service retry");
  } finally {
    game.dispose();
  }
});

it("does not reuse a prior striker contact after the stopped target is moved", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    for (let i = 0; i < 200; i++) game.world.step();
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(ball, 0);
    let i = 0;
    for (
      ;
      i < 8000 && !controller.replayState().contacted && !controller.fault;
      i++
    ) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [ball],
      );
      game.world.step();
      controller.afterStep();
    }
    expect(controller.replayState().contacted).toBe(true);
    controller.cancel();
    const p = ball.body.translation();
    ball.body.setTranslation({ x: p.x + 0.005, y: p.y, z: p.z }, true);
    expect(() => controller.retry(Math.floor(i / game.microsteps))).toThrow(
      "target moved while stopped",
    );
    expect(controller.phase).toBe("fault");
    expect(tray.feed.reservationKind).toBe("service");
  } finally {
    game.dispose();
  }
}, 30000);

it("closes the clear service stop despite an unrelated ball at the tray", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    for (let i = 0; i < 200; i++) game.world.step();
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(ball, 0);
    let i = 0;
    for (
      ;
      i < 12000 && controller.phase !== "resetting" && !controller.fault;
      i++
    ) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [ball],
      );
      game.lanes[0].plunger.step();
      game.world.step();
      controller.afterStep();
    }
    expect(controller.phase).toBe("resetting");
    const blocker = {
      id: "blocker",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    blocker.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    for (; i < 16000 && controller.phase !== "done" && !controller.fault; i++) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [ball, blocker],
      );
      game.world.step();
      controller.afterStep();
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("done");
    expect(tray.stop.openness).toBeLessThan(0.001);
  } finally {
    game.dispose();
  }
}, 30000);

it("does not credit contact with a stationary striker during an obstruction", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    for (let i = 0; i < 200; i++) game.world.step();
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(ball, 0);
    let i = 0;
    for (
      ;
      i < 8000 && controller.phase !== "driving" && !controller.fault;
      i++
    ) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [ball],
      );
      game.world.step();
      controller.afterStep();
    }
    expect(controller.phase).toBe("driving");
    const blocker = {
      id: "blocker",
      ...spawnSteelBall(game.world, game.lanes[0].ballPosition()),
    };
    blocker.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    const p = tray.pusher.body.translation(),
      f = tray.pusher["forward"];
    ball.body.setTranslation(
      { x: p.x + f.x * 0.0171, y: p.y + f.y * 0.0171, z: p.z + f.z * 0.0171 },
      true,
    );
    ball.body.setLinvel({ x: -f.x * 2, y: -f.y * 2, z: -f.z * 2 }, true);
    const before = tray.pusher.forwardPosition;
    controller.beforeStep(
      game.world.timestep,
      Math.floor(i / game.microsteps),
      [ball, blocker],
    );
    game.world.step();
    let impulse = 0;
    game.world.contactPair(tray.pusher.collider, ball.collider, (manifold) => {
      for (let j = 0; j < manifold.numContacts(); j++)
        impulse += manifold.contactImpulse(j);
    });
    controller.afterStep();
    expect(impulse).toBeGreaterThan(0);
    expect(tray.pusher.forwardPosition).toBeCloseTo(before, 7);
    expect(controller.replayState().contacted).toBe(false);
  } finally {
    game.dispose();
  }
}, 30000);

it("does not count jostling a blocked target as transaction progress", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    const blocker = {
      id: "blocker",
      ...spawnSteelBall(game.world, game.lanes[0].ballPosition()),
    };
    blocker.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    for (let i = 0; i < 200; i++) game.world.step();
    const rest = ball.body.translation();
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(ball, 0);
    let searched = false;
    for (let i = 0; i < 16000 && !controller.fault; i++) {
      if (i % 96 === 0)
        ball.body.setTranslation(
          { x: rest.x + ((i / 96) % 2 ? 0.002 : -0.002), y: rest.y, z: rest.z },
          true,
        );
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [ball, blocker],
      );
      game.world.step();
      controller.afterStep();
      searched ||= controller.searchRequested;
    }
    expect(searched).toBe(true);
    expect(controller.fault).toBe("Service transfer did not make progress");
  } finally {
    game.dispose();
  }
}, 30000);

it.each(["closing", "feeding"] as const)(
  "retains the service reservation during guarded %s clearance",
  (interrupted) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const tray = new ServiceTrayLab(
        game.world,
        1,
        game.feeds[0],
        game.lanes[0],
      );
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const ball = {
        id: "service",
        ...spawnSteelBall(game.world, tray.ballStart),
      };
      for (let i = 0; i < 200; i++) game.world.step();
      const controller = new ServiceTrayControllerLab(tray);
      controller.begin(ball, 0);
      let i = 0;
      for (
        ;
        i < 12000 &&
        (controller.phase !== interrupted ||
          (interrupted === "feeding" && tray.feed.gate.openness < 0.8)) &&
        !controller.fault;
        i++
      ) {
        controller.beforeStep(
          game.world.timestep,
          Math.floor(i / game.microsteps),
          [ball],
        );
        game.lanes[0].plunger.step();
        game.world.step();
        controller.afterStep();
      }
      expect(controller.phase).toBe(interrupted);
      controller.cancel();
      expect(() =>
        controller.clearAfterRemoval(Math.floor(i / game.microsteps)),
      ).toThrow("not been removed");
      game.world.removeRigidBody(ball.body);
      const gate = interrupted === "feeding" ? tray.feed.gate : tray.gate;
      const gatePosition = gate.body.translation();
      const normal = cornerFrame(1).normal;
      const blocker = {
        id: "blocker",
        ...spawnSteelBall(game.world, {
          x: gatePosition.x - normal.x * 0.035,
          y: gatePosition.y - normal.y * 0.035,
          z: gatePosition.z - normal.z * 0.035,
        }),
      };
      blocker.body.setBodyType(
        RAPIER.RigidBodyType.KinematicPositionBased,
        true,
      );
      const clearanceTick = Math.floor(i / game.microsteps);
      controller.clearAfterRemoval(clearanceTick);
      let firstSearchTick: number | null = null;
      let lastProgressTick: number | null = null;
      for (let end = i + 6 * 240 * game.microsteps; i < end; i++) {
        controller.beforeStep(
          game.world.timestep,
          Math.floor(i / game.microsteps),
          [blocker],
        );
        game.world.step();
        controller.afterStep();
        if (controller.searchRequested && firstSearchTick === null) {
          firstSearchTick = Math.floor(i / game.microsteps);
          const state = controller.replayState();
          lastProgressTick =
            interrupted === "feeding"
              ? state.feed!.watchdog.progressTick
              : state.watchdog.progressTick;
        }
      }
      expect(controller.phase).not.toBe("aborted");
      expect(controller.searchRequested).toBe(true);
      expect(firstSearchTick).toBe(lastProgressTick! + 1200);
      expect(tray.feed.reservationKind).toBe("service");
      game.world.removeRigidBody(blocker.body);
      for (
        let end = i + 12000;
        i < end && controller.phase !== "aborted" && !controller.fault;
        i++
      ) {
        controller.beforeStep(
          game.world.timestep,
          Math.floor(i / game.microsteps),
          [],
        );
        game.world.step();
        controller.afterStep();
      }
      expect(controller.fault).toBeNull();
      expect(controller.phase).toBe("aborted");
      expect(controller.searchRequested).toBe(false);
      expect(tray.feed.reservationKind).toBeNull();
      expect(tray.pusher.phase).toBe("parked");
      expect(tray.feed.pusher.phase).toBe("parked");
      expect(
        [tray.gate, tray.entryGate, tray.stop, tray.feed.gate].every(
          (g) => g.openness < 0.001,
        ),
      ).toBe(true);
    } finally {
      game.dispose();
    }
  },
  30000,
);

it("charges a disappeared-target fault to its actual tick before clearance", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(ball, 0);
    for (let i = 0; i < 40 * game.microsteps; i++) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [ball],
      );
      game.world.step();
      controller.afterStep();
    }
    game.world.removeRigidBody(ball.body);
    controller.beforeStep(game.world.timestep, 40, []);
    expect(controller.phase).toBe("fault");
    expect(controller.replayState()).toMatchObject({
      lastTick: 40,
      stepsThisTick: 1,
    });
    controller.clearAfterRemoval(40);
    for (let i = 1; i < game.microsteps; i++) {
      controller.beforeStep(game.world.timestep, 40, []);
      game.world.step();
      controller.afterStep();
    }
    expect(() => controller.beforeStep(game.world.timestep, 40, [])).toThrow(
      "Invalid service step",
    );
    expect(() => controller.clearAfterRemoval(41)).not.toThrow();
  } finally {
    game.dispose();
  }
});

it("clears a nested feeder when the outer target check fails before the feeder sees that tick", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const tray = new ServiceTrayLab(
      game.world,
      1,
      game.feeds[0],
      game.lanes[0],
    );
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const ball = {
      id: "service",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    for (let i = 0; i < 200; i++) game.world.step();
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(ball, 0);
    let i = 0;
    for (
      ;
      i < 12000 &&
      (controller.phase !== "feeding" || i % game.microsteps !== 0) &&
      !controller.fault;
      i++
    ) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [ball],
      );
      game.lanes[0].plunger.step();
      game.world.step();
      controller.afterStep();
    }
    expect(controller.phase).toBe("feeding");
    game.world.removeRigidBody(ball.body);
    const faultTick = Math.floor(i / game.microsteps);
    controller.beforeStep(game.world.timestep, faultTick, []);
    expect(controller.phase).toBe("fault");
    expect(controller.replayState().feed?.lastTick).toBe(faultTick - 1);
    expect(() => controller.clearAfterRemoval(faultTick + 1)).not.toThrow();
    i += game.microsteps;
    for (
      let end = i + 12000;
      i < end && controller.phase !== "aborted" && !controller.fault;
      i++
    ) {
      controller.beforeStep(
        game.world.timestep,
        Math.floor(i / game.microsteps),
        [],
      );
      game.world.step();
      controller.afterStep();
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("aborted");
    expect(tray.feed.reservationKind).toBeNull();
  } finally {
    game.dispose();
  }
}, 30000);
