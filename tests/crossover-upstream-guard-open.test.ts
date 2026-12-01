import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import {
  buildCrossoverUpstreamGuard,
  crossoverGuardFrame,
} from "../src/physics/crossover-upstream-guard";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([1, 2, 3, 4] as const)(
  "freezes corner %s's moving stop for a swept ball",
  (player) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const guard = buildCrossoverUpstreamGuard(world, player),
        frame = crossoverGuardFrame(player);
      guard.requestOpen(true);
      for (let step = 0; step < 20; step++) {
        guard.step(world.timestep, []);
        world.step();
      }
      const before = guard.openness;
      expect(before).toBeGreaterThan(0.3);
      const ball = {
        from: frame.toWorld({ x: -0.1, y: 0.26, z: 0 }),
        to: frame.toWorld({ x: 0.1, y: 0.26, z: 0 }),
        radius: 0.0135,
      };
      for (let step = 0; step < 20; step++) {
        expect(guard.step(world.timestep, [ball])).toBe(true);
        world.step();
      }
      expect(guard.openness).toBeCloseTo(before, 6);
      for (let step = 0; step < 55; step++) {
        expect(guard.step(world.timestep, [])).toBe(false);
        world.step();
      }
      expect(guard.openness).toBeGreaterThan(0.999);
      guard.requestOpen(false);
      for (let step = 0; step < 20; step++) {
        guard.step(world.timestep, []);
        world.step();
      }
      const closing = guard.openness;
      for (let step = 0; step < 20; step++) {
        expect(guard.step(world.timestep, [ball])).toBe(true);
        world.step();
      }
      expect(guard.openness).toBeCloseTo(closing, 6);
      for (let step = 0; step < 55; step++) {
        guard.step(world.timestep, []);
        world.step();
      }
      expect(guard.openness).toBeLessThan(0.001);
    } finally {
      world.free();
    }
  },
  30000,
);

it.each([1, 2, 3, 4] as const)(
  "experiments with the open upstream passage at corner %s",
  (player) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world, {
        continuousInlets: true,
        inletCoverFraction: 0.95,
      });
      const guard = buildCrossoverUpstreamGuard(world, player);
      const frame = crossoverGuardFrame(player);
      const side = player === 2 || player === 4 ? -1 : 1;
      guard.requestOpen(true);
      for (let step = 0; step < 55; step++) {
        guard.step(world.timestep, []);
        world.step();
      }
      expect(guard.openness).toBeGreaterThan(0.999);
      const envelope = new RAPIER.Ball(0.02025),
        rotation = { x: 0, y: 0, z: 0, w: 1 };
      for (let x = 0; x <= 0.04; x += 0.005) {
        const center = frame.toWorld({ x, y: 0.26, z: side * 0.00375 });
        expect(guard.collider.intersectsShape(envelope, center, rotation)).toBe(
          false,
        );
        for (const part of lab.inletTracks[player - 1])
          expect(
            part.collider.intersectsShape(envelope, center, rotation),
          ).toBe(false);
      }
    } finally {
      world.free();
    }
  },
  30000,
);

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [1, 6, 12].map((speed) => [player, speed] as const),
  ),
)(
  "passes an upstream shot at corner %s, %s m/s",
  (player, speed) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      new CrossoverLab(world, {
        continuousInlets: true,
        inletCoverFraction: 0.95,
      });
      const guard = buildCrossoverUpstreamGuard(world, player);
      const frame = crossoverGuardFrame(player);
      const sx = player === 1 || player === 4 ? -1 : 1,
        sz = player <= 2 ? -1 : 1;
      const pocket = frame.toLocal({
        x: sx * 0.16845,
        y: 0.235,
        z: sz * 0.112,
      });
      guard.requestOpen(true);
      for (let step = 0; step < 55; step++) {
        guard.step(world.timestep, []);
        world.step();
      }
      const factor = speed / 12;
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(sx * 0.38, 0.257342, sz * 0.317028)
          .setLinvel(
            -sx * 11.3154 * factor,
            -0.33732 * factor,
            -sz * 3.98088 * factor,
          )
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135)
          .setMass(0.08)
          .setFriction(PLAYFIELD_FRICTION)
          .setRestitution(PLAYFIELD_RESTITUTION),
        body,
      );
      let furthest = -Infinity,
        crossed = false,
        reachedPocket = false,
        touchedGuard = false,
        settledTicks = 0,
        maxSettledTicks = 0;
      let previous = frame.toLocal(body.translation());
      for (let step = 0; step < 2400; step++) {
        world.step();
        const point = frame.toLocal(body.translation());
        world.contactPair(guard.collider, collider, (manifold) => {
          for (let i = 0; i < manifold.numContacts(); i++)
            if (manifold.contactImpulse(i) > 0) touchedGuard = true;
        });
        const speed = body.linvel();
        if (
          Math.hypot(point.x - pocket.x, point.z - pocket.z) < 0.012 &&
          point.y > 0.22 &&
          point.y < 0.26 &&
          Math.hypot(speed.x, speed.y, speed.z) < 0.05
        ) {
          settledTicks++;
          maxSettledTicks = Math.max(maxSettledTicks, settledTicks);
        } else settledTicks = 0;
        furthest = Math.max(furthest, point.x);
        if (
          previous.x < 0.0545 &&
          point.x >= 0.0545 &&
          Math.abs(point.z) < 0.02 &&
          point.y > 0.22 &&
          point.y < 0.28
        )
          crossed = true;
        if (
          crossed &&
          point.x > 0.06 &&
          point.x < 0.13 &&
          Math.abs(point.z) < 0.025 &&
          point.y > 0.22 &&
          point.y < 0.28
        )
          reachedPocket = true;
        previous = point;
      }
      if (process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            speed,
            furthest,
            crossed,
            touchedGuard,
            maxSettledTicks,
            end: body.translation(),
          }) + "\n",
        );
      expect(crossed).toBe(true);
      expect(reachedPocket).toBe(true);
      expect(maxSettledTicks).toBeGreaterThanOrEqual(120);
    } finally {
      world.free();
    }
  },
  30000,
);
