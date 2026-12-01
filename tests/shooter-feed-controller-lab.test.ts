import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  createCrownWorld,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
import { ShooterLane } from "../src/physics/shooter-lane";
import { ShooterFeedLab } from "../src/physics/shooter-feed-lab";
import { ShooterFeedControllerLab } from "../src/physics/shooter-feed-controller-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { GameSimulation } from "../src/simulation/game";
import { existingGameBalls } from "./game-ball-fixture";

beforeAll(async () => {
  await RAPIER.init();
});

it("rejects a plunger from a different Rapier world even if handles match", () => {
  const a = createCrownWorld(true),
    b = createCrownWorld(true);
  try {
    const laneA = new ShooterLane(a.world, 1, true),
      laneB = new ShooterLane(b.world, 1, true);
    const feed = new ShooterFeedLab(a.world, 1);
    const local = laneA.plunger.body.collider(0),
      foreign = laneB.plunger.body.collider(0);
    expect(local.handle).toBe(foreign.handle);
    expect(() => new ShooterFeedControllerLab(feed, 1, foreign)).toThrow(
      "different world",
    );
  } finally {
    a.dispose();
    b.dispose();
  }
});

it.each([480, 960])(
  "bounds feeder microsteps and retry ticks at %s Hz",
  (rate) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    world.timestep = 1 / rate;
    try {
      const lane = new ShooterLane(world, 1, true),
        hardware = new ShooterFeedLab(world, 1);
      const target = {
        id: "target",
        ...spawnSteelBall(world, hardware.ballStart),
      };
      const controller = new ShooterFeedControllerLab(
        hardware,
        1,
        lane.plunger.body.collider(0),
      );
      controller.begin(target, 0);
      for (let i = 0; i < rate / 240; i++) {
        controller.beforeStep(world.timestep, 0, [target]);
        world.step();
        controller.afterStep(world);
      }
      controller.cancel();
      expect(() => controller.retry(0)).not.toThrow();
      expect(() => controller.beforeStep(world.timestep, 0, [target])).toThrow(
        "Invalid feed step",
      );
      expect(() => controller.retry(2)).toThrow("Invalid feed retry tick");
    } finally {
      fixture.dispose();
    }
  },
);

it("retains feed ownership until a removed target's hardware clears safely", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    lane.plunger.charge(0.65);
    for (let i = 0; i < 5; i++) {
      lane.plunger.step();
      world.step();
    }
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    let i = 0;
    for (
      ;
      i < 4000 && controller.phase !== "driving" && !controller.fault;
      i++
    ) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.phase).toBe("driving");
    controller.cancel();
    expect(() => controller.clearAfterRemoval(Math.floor(i / 4))).toThrow(
      "not been removed",
    );
    expect(hardware.reservationKind).toBe("feed");
    world.removeRigidBody(target.body);
    const stage = hardware.pusher["staged"];
    const blocker = {
      id: "blocker",
      ...spawnSteelBall(world, { x: stage.x, y: stage.y + 0.04, z: stage.z }),
    };
    blocker.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    controller.clearAfterRemoval(Math.floor(i / 4));
    for (let n = 0; n < 400; n++, i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [blocker]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.phase).toBe("clearing");
    expect(hardware.reservationKind).toBe("feed");
    world.removeRigidBody(blocker.body);
    for (
      let n = 0;
      n < 4000 && controller.phase !== "aborted" && !controller.fault;
      n++, i++
    ) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), []);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("aborted");
    expect(hardware.pusher.phase).toBe("parked");
    expect(hardware.gate.openness).toBeLessThan(0.001);
    expect(hardware.reservationKind).toBeNull();
  } finally {
    fixture.dispose();
  }
}, 30000);

it("does not credit contact against a frozen feeder striker", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    lane.plunger.charge(0.65);
    for (let i = 0; i < 5; i++) {
      lane.plunger.step();
      world.step();
    }
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    let i = 0;
    for (
      ;
      i < 4000 && controller.phase !== "driving" && !controller.fault;
      i++
    ) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.phase).toBe("driving");
    const blocker = {
      id: "blocker",
      ...spawnSteelBall(world, lane.ballPosition()),
    };
    blocker.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    const p = hardware.pusher.body.translation(),
      f = hardware.pusher["forward"];
    target.body.setTranslation(
      { x: p.x + f.x * 0.0171, y: p.y, z: p.z + f.z * 0.0171 },
      true,
    );
    target.body.setLinvel({ x: -f.x * 2, y: 0, z: -f.z * 2 }, true);
    const before = hardware.pusher.forwardPosition;
    controller.beforeStep(world.timestep, Math.floor(i / 4), [target, blocker]);
    world.step();
    let impulse = 0;
    world.contactPair(hardware.pusher.collider, target.collider, (m) => {
      for (let j = 0; j < m.numContacts(); j++) impulse += m.contactImpulse(j);
    });
    controller.afterStep(world);
    expect(impulse).toBeGreaterThan(0);
    expect(hardware.pusher.forwardPosition).toBeCloseTo(before, 7);
    expect(controller.replayState().contacted).toBe(false);
  } finally {
    fixture.dispose();
  }
}, 30000);

it("restages a missed feed only when its ball is physically back under the hood", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    lane.plunger.charge(0.65);
    for (let i = 0; i < 5; i++) {
      lane.plunger.step();
      world.step();
    }
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    let i = 0;
    for (
      ;
      i < 4000 && controller.phase !== "driving" && !controller.fault;
      i++
    ) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.phase).toBe("driving");
    target.body.setTranslation({ x: 0, y: 0.3, z: 0 }, true);
    target.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    for (; i < 8000 && !controller.fault; i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.fault).toContain("did not confirm");
    expect(() => controller.retry(Math.floor(i / 4))).toThrow(
      "physical restaging",
    );
    target.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    target.body.setTranslation(hardware.ballStart, true);
    target.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    controller.retry(Math.floor(i / 4));
    for (; i < 16000 && controller.phase !== "done" && !controller.fault; i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("done");
  } finally {
    fixture.dispose();
  }
}, 30000);

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [480, 960].map((rate) => [player, rate] as const),
  ),
)(
  "runs a contact-confirmed feed transaction for corner %s at %s Hz",
  (player, rate) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    world.timestep = 1 / rate;
    try {
      const lane = new ShooterLane(world, player, true),
        hardware = new ShooterFeedLab(world, player);
      lane.plunger.charge(0.65);
      for (let i = 0; i < 5; i++) {
        lane.plunger.step();
        world.step();
      }
      const ball = spawnSteelBall(world, hardware.ballStart),
        target = { id: "base-1", ...ball };
      const controller = new ShooterFeedControllerLab(
        hardware,
        player,
        lane.plunger.body.collider(0),
      );
      controller.begin(target, 0);
      for (
        let i = 0;
        i < rate * 16 && controller.phase !== "done" && !controller.fault;
        i++
      ) {
        controller.beforeStep(world.timestep, Math.floor(i / (rate / 240)), [
          target,
        ]);
        world.step();
        controller.afterStep(world);
      }
      if (process.env.FEED_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            phase: controller.phase,
            fault: controller.fault,
            pusher: hardware.pusher.phase,
            gate: hardware.gate.openness,
            position: ball.body.translation(),
          }) + "\n",
        );
      expect(controller.fault).toBeNull();
      expect(controller.phase).toBe("done");
      expect(hardware.gate.openness).toBeLessThan(0.001);
      expect(hardware.pusher.phase).toBe("parked");
    } finally {
      fixture.dispose();
    }
  },
  30000,
);

it.each([1, 2, 3, 4] as const)(
  "rejects the reviewed out-of-range staged ball at corner %s",
  (player) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    try {
      const lane = new ShooterLane(world, player, true),
        hardware = new ShooterFeedLab(world, player);
      const bad = spawnSteelBall(
        world,
        cornerPoint(cornerFrame(player), 0.177, lane.side * 0.4, 0.0235),
      );
      const controller = new ShooterFeedControllerLab(
        hardware,
        player,
        lane.plunger.body.collider(0),
      );
      expect(() => controller.begin({ id: "bad", ...bad }, 0)).toThrow(
        /not staged/,
      );
      expect(controller.phase).toBe("idle");
      expect(hardware.gate.openness).toBe(0);
    } finally {
      fixture.dispose();
    }
  },
);

it("reports a stalled feed without driving through an obstructing ball", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    lane.plunger.charge(0.65);
    for (let i = 0; i < 5; i++) {
      lane.plunger.step();
      world.step();
    }
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const other = {
      id: "other",
      ...spawnSteelBall(
        world,
        cornerPoint(cornerFrame(1), 0.194, lane.side * 0.3, 0.0235),
      ),
    };
    other.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    let searchTick = -1,
      faultTick = -1;
    for (let i = 0; i < 960 * 18 && !controller.fault; i++) {
      const tick = Math.floor(i / 4);
      controller.beforeStep(world.timestep, tick, [target, other]);
      if (controller.searchRequested && searchTick < 0) searchTick = tick;
      if (controller.fault) faultTick = tick;
      world.step();
      controller.afterStep(world);
    }
    expect(controller.searchRequested).toBe(true);
    expect(controller.fault).toBe("Feed did not make progress");
    expect(searchTick).toBe(1200);
    expect(faultTick).toBe(3600);
    expect(
      hardware.pusher.collider.contactCollider(other.collider, 0),
    ).toBeNull();
    world.removeRigidBody(other.body);
    controller.retry(faultTick + 1);
    for (
      let i = 0;
      i < 960 * 8 && controller.phase !== "done" && !controller.fault;
      i++
    ) {
      controller.beforeStep(world.timestep, faultTick + 1 + Math.floor(i / 4), [
        target,
      ]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("done");
  } finally {
    fixture.dispose();
  }
}, 30000);

it("performs a guarded gate search while staging is blocked and resumes after clearance", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1),
      frame = cornerFrame(1);
    lane.plunger.charge(0.65);
    for (let i = 0; i < 5; i++) {
      lane.plunger.step();
      world.step();
    }
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const blocker = {
      id: "blocker",
      ...spawnSteelBall(
        world,
        cornerPoint(frame, 0.194, lane.side * 0.41, 0.065),
      ),
    };
    blocker.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    let searched = false,
      closed = false,
      reopened = false,
      i = 0;
    for (; i < 960 * 8 && !reopened && !controller.fault; i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [
        target,
        blocker,
      ]);
      world.step();
      controller.afterStep(world);
      if (controller.searchRequested) searched = true;
      if (searched && hardware.gate.openness < 0.001) closed = true;
      if (closed && hardware.gate.openness > 0.999) reopened = true;
      const contact = hardware.pusher.collider.contactCollider(
        blocker.collider,
        0,
      );
      expect(contact === null || contact.distance >= -0.0001).toBe(true);
    }
    expect(searched && closed && reopened).toBe(true);
    world.removeRigidBody(blocker.body);
    for (
      const end = i + 960 * 8;
      i < end && controller.phase !== "done" && !controller.fault;
      i++
    ) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("done");
  } finally {
    fixture.dispose();
  }
}, 30000);

it("cancels a queued gate movement if the physics step is not completed", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    const before = hardware.gate.body.translation();
    controller.beforeStep(world.timestep, 0, [target]);
    controller.beforeStep(world.timestep, 0, [target]);
    world.step();
    const after = hardware.gate.body.translation();
    expect(controller.fault).toBe("Feed step was not completed");
    expect(
      Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z),
    ).toBeLessThan(0.00001);
  } finally {
    fixture.dispose();
  }
});

it("rejects replacement of the caller's mutable target record", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    const replacement = spawnSteelBall(world, hardware.ballStart);
    world.removeRigidBody(target.body);
    target.body = replacement.body;
    target.collider = replacement.collider;
    controller.beforeStep(world.timestep, 0, [target]);
    expect(controller.fault).toBe("Feed target changed or disappeared");
  } finally {
    fixture.dispose();
  }
});

it("cancels pending motion when the caller abandons a feed", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    const before = hardware.gate.body.translation();
    controller.beforeStep(world.timestep, 0, [target]);
    controller.cancel();
    world.step();
    const after = hardware.gate.body.translation();
    expect(controller.fault).toBe("Feed cancelled");
    expect(
      Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z),
    ).toBeLessThan(0.00001);
  } finally {
    fixture.dispose();
  }
});

it("does not complete from old plunger contact after the ball leaves", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    lane.plunger.charge(0.65);
    for (let i = 0; i < 5; i++) {
      lane.plunger.step();
      world.step();
    }
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    let i = 0;
    for (
      ;
      i < 960 * 8 &&
      !(controller.phase === "closing" && hardware.gate.openness < 0.1);
      i++
    ) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.phase).toBe("closing");
    const p = target.body.translation();
    target.body.setTranslation({ x: p.x, y: p.y + 1, z: p.z }, true);
    controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
    world.step();
    controller.afterStep(world);
    expect(controller.phase).not.toBe("done");
  } finally {
    fixture.dispose();
  }
}, 30000);

it("requires the full settle duration when the physics rate changes", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    lane.plunger.charge(0.65);
    for (let i = 0; i < 5; i++) {
      lane.plunger.step();
      world.step();
    }
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    let time = 0,
      contactAt: number | null = null;
    for (
      let i = 0;
      i < 16000 && controller.phase !== "done" && !controller.fault;
      i++
    ) {
      const dt = world.timestep;
      controller.beforeStep(dt, Math.floor(time * 240), [target]);
      world.step();
      time += dt;
      let touching = false;
      world.contactPair(
        lane.plunger.body.collider(0),
        target.collider,
        (manifold) => {
          touching ||= manifold.numSolverContacts() > 0;
        },
      );
      if (touching && contactAt === null) {
        contactAt = time;
        world.timestep = 1 / 480;
      }
      controller.afterStep(world);
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("done");
    expect(contactAt).not.toBeNull();
    expect(time - contactAt!).toBeGreaterThanOrEqual(0.099);
  } finally {
    fixture.dispose();
  }
}, 30000);

it("waits for an occupied shooter lane before opening and completes after it clears", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    lane.plunger.charge(0.65);
    for (let i = 0; i < 5; i++) {
      lane.plunger.step();
      world.step();
    }
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const occupied = {
      id: "occupied",
      ...spawnSteelBall(world, lane.ballPosition()),
    };
    occupied.body.setBodyType(
      RAPIER.RigidBodyType.KinematicPositionBased,
      true,
    );
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    for (let i = 0; i < 960; i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [
        target,
        occupied,
      ]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.phase).toBe("opening");
    expect(hardware.gate.openness).toBeLessThan(0.001);
    expect(hardware.pusher.phase).toBe("parked");
    world.removeRigidBody(occupied.body);
    let maxPenetration = 0;
    for (
      let i = 960;
      i < 960 * 10 && controller.phase !== "done" && !controller.fault;
      i++
    ) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      const contact = hardware.pusher.collider.contactCollider(
        target.collider,
        0,
      );
      if (contact) maxPenetration = Math.max(maxPenetration, -contact.distance);
      controller.afterStep(world);
    }
    if (process.env.FEED_TRACE)
      process.stderr.write(
        JSON.stringify({
          phase: controller.phase,
          fault: controller.fault,
          pusher: hardware.pusher.phase,
          position: target.body.translation(),
          velocity: target.body.linvel(),
          sleeping: target.body.isSleeping(),
          striker: hardware.pusher.body.translation(),
        }) + "\n",
      );
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("done");
    expect(maxPenetration).toBeLessThan(0.001);
  } finally {
    fixture.dispose();
  }
}, 30000);

it("withdraws an open gate if another ball enters the shooter before the drive", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    lane.plunger.charge(0.65);
    for (let i = 0; i < 5; i++) {
      lane.plunger.step();
      world.step();
    }
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    let i = 0;
    for (; i < 960 && controller.phase !== "staging"; i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.phase).toBe("staging");
    const other = {
      id: "other",
      ...spawnSteelBall(world, lane.ballPosition()),
    };
    other.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    for (const end = i + 960; i < end; i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target, other]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.phase).toBe("staging");
    expect(hardware.gate.openness).toBeLessThan(0.001);
    world.removeRigidBody(other.body);
    for (
      const end = i + 960 * 8;
      i < end && controller.phase !== "done" && !controller.fault;
      i++
    ) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("done");
  } finally {
    fixture.dispose();
  }
}, 30000);

it("holds a committed striker when a second ball enters the shooter", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    lane.plunger.charge(0.65);
    for (let i = 0; i < 5; i++) {
      lane.plunger.step();
      world.step();
    }
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    let i = 0;
    for (; i < 960 && controller.phase !== "driving"; i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.phase).toBe("driving");
    const other = {
      id: "other",
      ...spawnSteelBall(world, lane.ballPosition()),
    };
    other.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    const before = hardware.pusher.body.translation();
    for (const end = i + 480; i < end; i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target, other]);
      world.step();
      controller.afterStep(world);
    }
    const after = hardware.pusher.body.translation();
    expect(
      Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z),
    ).toBeLessThan(0.0001);
    expect(controller.phase).toBe("driving");
    world.removeRigidBody(other.body);
    for (
      const end = i + 960 * 8;
      i < end && controller.phase !== "done" && !controller.fault;
      i++
    ) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("done");
  } finally {
    fixture.dispose();
  }
}, 30000);

it("runs four simultaneous feeder transactions beside the current machine", () => {
  const game = new GameSimulation(null, 4, 144),
    world = game.world;
  try {
    for (const ball of existingGameBalls(world))
      world.removeRigidBody(ball.body);
    const hardware = game.feeds;
    const balls = hardware.map((feed, i) => ({
      id: `base-${i + 1}`,
      ...spawnSteelBall(world, feed.ballStart),
    }));
    const controllers = hardware.map(
      (feed, i) =>
        new ShooterFeedControllerLab(
          feed,
          (i + 1) as 1 | 2 | 3 | 4,
          game.lanes[i].plunger.body.collider(0),
        ),
    );
    controllers.forEach((controller, i) => controller.begin(balls[i], 0));
    for (
      let i = 0;
      i < 960 * 16 && controllers.some((c) => c.phase !== "done" && !c.fault);
      i++
    ) {
      for (const controller of controllers)
        controller.beforeStep(world.timestep, Math.floor(i / 4), balls);
      world.step();
      for (const controller of controllers) controller.afterStep(world);
    }
    expect(controllers.map((c) => c.fault)).toEqual([null, null, null, null]);
    expect(controllers.map((c) => c.phase)).toEqual([
      "done",
      "done",
      "done",
      "done",
    ]);
  } finally {
    game.dispose();
  }
}, 30000);

it("charges a disappeared-target feeder fault to its actual tick before clearance", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  world.timestep = 1 / 960;
  try {
    const lane = new ShooterLane(world, 1, true),
      hardware = new ShooterFeedLab(world, 1);
    const target = {
      id: "target",
      ...spawnSteelBall(world, hardware.ballStart),
    };
    const controller = new ShooterFeedControllerLab(
      hardware,
      1,
      lane.plunger.body.collider(0),
    );
    controller.begin(target, 0);
    for (let i = 0; i < 40 * 4; i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 4), [target]);
      world.step();
      controller.afterStep(world);
    }
    world.removeRigidBody(target.body);
    controller.beforeStep(world.timestep, 40, []);
    expect(controller.phase).toBe("fault");
    expect(controller.replayState()).toMatchObject({
      lastTick: 40,
      stepsThisTick: 1,
    });
    controller.clearAfterRemoval(40);
    for (let i = 1; i < 4; i++) {
      controller.beforeStep(world.timestep, 40, []);
      world.step();
      controller.afterStep(world);
    }
    expect(() => controller.beforeStep(world.timestep, 40, [])).toThrow(
      "Invalid feed step",
    );
    expect(() => controller.clearAfterRemoval(41)).not.toThrow();
  } finally {
    fixture.dispose();
  }
});
