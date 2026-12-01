import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import {
  createCrownWorld,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
import { installCornerBarriers } from "../src/physics/corner-barriers";
import { ShooterLane } from "../src/physics/shooter-lane";
import { ShooterFeedLab } from "../src/physics/shooter-feed-lab";
import { cornerFrame } from "../src/table/corners";
import { cornerPoint } from "../src/table/corners";
import { GameSimulation } from "../src/simulation/game";
import { existingGameBalls } from "./game-ball-fixture";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([1, 2, 3, 4] as const)(
  "covers the entire spawn sphere under shooter %s's hood from the overhead camera",
  (player) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const feed = game.feeds[player - 1];
      const hood = feed.fixed[2],
        p = hood.translation(),
        q = hood.rotation();
      const rotation = new THREE.Quaternion(q.x, q.y, q.z, q.w);
      const vertices = (
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ] as const
      ).map(([x, z]) =>
        new THREE.Vector3(x * 0.035, -0.003, z * 0.035)
          .applyQuaternion(rotation)
          .add(new THREE.Vector3(p.x, p.y, p.z)),
      );
      const center = feed.ballStart;
      expect(Math.min(...vertices.map((v) => v.y))).toBeGreaterThan(
        center.y + 0.0135,
      );
      let sign = 0;
      for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i],
          b = vertices[(i + 1) % vertices.length];
        const cross =
          (b.x - a.x) * (center.z - a.z) - (b.z - a.z) * (center.x - a.x);
        sign ||= Math.sign(cross);
        expect(Math.sign(cross)).toBe(sign);
        expect(
          Math.abs(cross) / Math.hypot(b.x - a.x, b.z - a.z),
        ).toBeGreaterThan(0.0135);
      }
    } finally {
      game.dispose();
    }
  },
);

function checkPhysicalLaunch(
  world: RAPIER.World,
  lane: ShooterLane,
  feed: ShooterFeedLab,
  ball: RAPIER.RigidBody,
): void {
  feed.gate.requestOpen(false);
  for (let i = 0; i < 200; i++) {
    const p = ball.translation();
    feed.gate.step(world.timestep, [{ from: p, to: p, radius: 0.0135 }]);
    world.step();
  }
  expect(feed.gate.openness).toBeLessThan(0.001);
  lane.flap.requestOpen(true);
  lane.plunger.release();
  const frame = cornerFrame(lane.player);
  let furthest = -Infinity;
  let maxState: object | null = null;
  let crossedLaneExit = false;
  const contacts = new Map<number, object>();
  for (let i = 0; i < 1920; i++) {
    const from = ball.translation(),
      v = ball.linvel(),
      dt = world.timestep;
    const sweep = {
      from,
      to: { x: from.x + v.x * dt, y: from.y + v.y * dt, z: from.z + v.z * dt },
      radius: 0.0135,
    };
    lane.plunger.step();
    lane.flap.step(dt, [sweep]);
    feed.gate.step(dt, [sweep]);
    world.step();
    if (process.env.FEED_TRACE && ball.collider(0))
      world.contactPairsWith(ball.collider(0), (other) => {
        world.contactPair(ball.collider(0), other, (manifold) => {
          if (manifold.numSolverContacts())
            contacts.set(other.handle, {
              position: other.translation(),
              type: other.shape.type,
              label:
                other.handle === lane.plunger.body.collider(0).handle
                  ? "plunger"
                  : other.handle === feed.gate.collider.handle
                    ? "gate"
                    : other.handle === feed.pusher.collider.handle
                      ? "pusher"
                      : `lane-${lane.colliders.findIndex((c) => c.handle === other.handle)}-feed-${feed.fixed.findIndex((c) => c.handle === other.handle)}`,
            });
        });
      });
    const p = ball.translation();
    const u =
      (p.x - frame.origin.x) * frame.inward.x +
      (p.y - frame.origin.y) * frame.inward.y +
      (p.z - frame.origin.z) * frame.inward.z;
    const s =
      (p.x - frame.origin.x) * frame.right.x +
      (p.y - frame.origin.y) * frame.right.y +
      (p.z - frame.origin.z) * frame.right.z;
    const h =
      (p.x - frame.origin.x) * frame.normal.x +
      (p.y - frame.origin.y) * frame.normal.y +
      (p.z - frame.origin.z) * frame.normal.z;
    if (
      u > 0.4 &&
      u < 0.45 &&
      Math.abs(s - lane.side * 0.26) < 0.04 &&
      h > 0 &&
      h < 0.1
    )
      crossedLaneExit = true;
    if (u > furthest) {
      furthest = u;
      maxState = { p, velocity: ball.linvel(), spin: ball.angvel(), tick: i };
    }
  }
  if (process.env.FEED_TRACE)
    process.stderr.write(
      JSON.stringify({
        player: lane.player,
        furthest,
        maxState,
        contacts: [...contacts.values()],
      }) + "\n",
    );
  expect(furthest).toBeGreaterThan(0.4);
  expect(crossedLaneExit).toBe(true);
}

it.each([1, 2, 3, 4] as const)(
  "experimentally feeds an existing ball sideways into shooter %s",
  (player) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    world.timestep = 1 / 960;
    try {
      installCornerBarriers(world);
      const lane = new ShooterLane(world, player, true);
      const feed = new ShooterFeedLab(world, player);
      lane.plunger.charge(0.65);
      feed.gate.requestOpen(true);
      for (let i = 0; i < 240; i++) {
        lane.plunger.step();
        feed.gate.step(world.timestep, []);
        world.step();
      }
      expect(feed.gate.openness).toBeGreaterThan(0.999);
      const ball = spawnSteelBall(world, feed.ballStart);
      const handle = ball.body.handle;
      feed.pusher.stage();
      let drove = false,
        contacted = false;
      for (let i = 0; i < 960 * 4; i++) {
        const from = ball.body.translation(),
          v = ball.body.linvel(),
          dt = world.timestep;
        const sweep = {
          from,
          to: {
            x: from.x + v.x * dt,
            y: from.y + v.y * dt,
            z: from.z + v.z * dt,
          },
          radius: 0.0135,
        };
        if (!drove && feed.pusher.phase === "staged") {
          feed.pusher.drive();
          drove = true;
        }
        feed.pusher.step(dt, [sweep], sweep);
        feed.gate.step(dt, [sweep]);
        world.step();
        world.contactPair(feed.pusher.collider, ball.collider, (manifold) => {
          if (manifold.numSolverContacts()) contacted = true;
        });
      }
      const p = ball.body.translation(),
        f = cornerFrame(player),
        d = { x: p.x - f.origin.x, y: p.y - f.origin.y, z: p.z - f.origin.z };
      const u = d.x * f.inward.x + d.y * f.inward.y + d.z * f.inward.z;
      const s = d.x * f.right.x + d.y * f.right.y + d.z * f.right.z;
      if (process.env.FEED_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            u,
            s,
            p,
            phase: feed.pusher.phase,
            contacted,
          }) + "\n",
        );
      expect(ball.body.handle).toBe(handle);
      expect(contacted).toBe(true);
      expect(Math.abs(s - lane.side * 0.26)).toBeLessThan(0.02);
      expect(u).toBeGreaterThan(0.06);
      expect(u).toBeLessThan(0.16);
      checkPhysicalLaunch(world, lane, feed, ball.body);
    } finally {
      fixture.dispose();
    }
  },
  30000,
);

it.each([1, 2, 3, 4] as const)(
  "stops the side-feed gate before an obstructing ball at corner %s",
  (player) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    world.timestep = 1 / 960;
    try {
      const lane = new ShooterLane(world, player, true);
      const feed = new ShooterFeedLab(world, player),
        frame = cornerFrame(player);
      feed.gate.requestOpen(true);
      for (let i = 0; i < 200; i++) {
        feed.gate.step(world.timestep, []);
        world.step();
      }
      const position = cornerPoint(frame, 0.21, lane.side * 0.292, 0.0235);
      const ball = spawnSteelBall(world, position);
      ball.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
      feed.gate.requestOpen(false);
      let blocked = false;
      for (let i = 0; i < 300; i++) {
        const p = ball.body.translation(),
          sweep = { from: p, to: p, radius: 0.0135 };
        const stopped = feed.gate.step(world.timestep, [sweep]);
        blocked ||= stopped;
        world.step();
      }
      expect(blocked).toBe(true);
      expect(feed.gate.openness).toBeGreaterThan(0);
      const contact = feed.gate.collider.contactCollider(ball.collider, 0);
      expect(contact === null || contact.distance >= -0.0001).toBe(true);
      world.removeRigidBody(ball.body);
      for (let i = 0; i < 200; i++) {
        feed.gate.step(world.timestep, []);
        world.step();
      }
      expect(feed.gate.openness).toBeLessThan(0.001);
    } finally {
      fixture.dispose();
    }
  },
);

it.each([1, 2, 3, 4] as const)(
  "covers the initial feed-ball silhouette from the overhead view at corner %s",
  (player) => {
    const fixture = createCrownWorld(true);
    try {
      const feed = new ShooterFeedLab(fixture.world, player);
      const hood = feed.fixed[2],
        center = feed.ballStart;
      for (let ring = 0; ring <= 4; ring++)
        for (let i = 0; i < 32; i++) {
          const angle = (i * Math.PI) / 16,
            radius = (0.0135 * ring) / 4;
          const ray = new RAPIER.Ray(
            {
              x: center.x + radius * Math.cos(angle),
              y: center.y + 1,
              z: center.z + radius * Math.sin(angle),
            },
            { x: 0, y: -1, z: 0 },
          );
          expect(
            hood.castRay(ray, 2, true),
            `ring ${ring}, sample ${i}`,
          ).toBeGreaterThanOrEqual(0);
        }
    } finally {
      fixture.dispose();
    }
  },
);

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [1, 3, 6, 12].map((speed) => [player, speed] as const),
  ),
)(
  "blocks a %s-corner shooter ball moving outward at %s m/s while the feed gate is closed",
  (player, speed) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    world.timestep = 1 / 960;
    try {
      const lane = new ShooterLane(world, player, true);
      const feed = new ShooterFeedLab(world, player),
        frame = cornerFrame(player);
      const ball = spawnSteelBall(
        world,
        cornerPoint(frame, 0.21, lane.side * 0.26, 0.0235),
      );
      ball.body.setLinvel(
        {
          x: lane.side * frame.right.x * speed,
          y: lane.side * frame.right.y * speed,
          z: lane.side * frame.right.z * speed,
        },
        true,
      );
      let furthest = -Infinity,
        contacted = false;
      for (let i = 0; i < 240; i++) {
        const from = ball.body.translation(),
          v = ball.body.linvel(),
          dt = world.timestep;
        feed.gate.step(dt, [
          {
            from,
            to: {
              x: from.x + v.x * dt,
              y: from.y + v.y * dt,
              z: from.z + v.z * dt,
            },
            radius: 0.0135,
          },
        ]);
        world.step();
        world.contactPair(feed.gate.collider, ball.collider, (manifold) => {
          if (manifold.numSolverContacts()) contacted = true;
        });
        const p = ball.body.translation();
        furthest = Math.max(
          furthest,
          lane.side *
            ((p.x - frame.origin.x) * frame.right.x +
              (p.y - frame.origin.y) * frame.right.y +
              (p.z - frame.origin.z) * frame.right.z),
        );
      }
      expect(contacted).toBe(true);
      expect(furthest).toBeLessThan(0.312);
    } finally {
      fixture.dispose();
    }
  },
);

it.each([1, 2, 3, 4] as const)(
  "contains the reviewed airborne closed-gate escape at corner %s",
  (player) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    world.timestep = 1 / 960;
    try {
      const lane = new ShooterLane(world, player, true),
        feed = new ShooterFeedLab(world, player),
        frame = cornerFrame(player);
      const ball = spawnSteelBall(
        world,
        cornerPoint(frame, 0.21, lane.side * 0.26, 0.085),
      );
      ball.body.setLinvel(
        {
          x: lane.side * frame.right.x * 12,
          y: lane.side * frame.right.y * 12,
          z: lane.side * frame.right.z * 12,
        },
        true,
      );
      let furthest = -Infinity,
        touched = false;
      for (let i = 0; i < 240; i++) {
        const from = ball.body.translation(),
          v = ball.body.linvel(),
          dt = world.timestep;
        feed.gate.step(dt, [
          {
            from,
            to: {
              x: from.x + v.x * dt,
              y: from.y + v.y * dt,
              z: from.z + v.z * dt,
            },
            radius: 0.0135,
          },
        ]);
        world.step();
        world.contactPair(feed.fixed[3], ball.collider, (manifold) => {
          if (manifold.numSolverContacts()) touched = true;
        });
        const p = ball.body.translation();
        furthest = Math.max(
          furthest,
          lane.side *
            ((p.x - frame.origin.x) * frame.right.x +
              (p.y - frame.origin.y) * frame.right.y +
              (p.z - frame.origin.z) * frame.right.z),
        );
      }
      expect(touched).toBe(true);
      expect(furthest).toBeLessThan(0.32);
    } finally {
      fixture.dispose();
    }
  },
);

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [0.18, 0.21, 0.24].flatMap((u) =>
      [0.05, 0.085, 0.2, 0.33].flatMap((h) =>
        [3, 12].map((speed) => [player, u, h, speed] as const),
      ),
    ),
  ),
)(
  "samples closed-feed containment at corner %s u=%s h=%s speed=%s",
  (player, u, h, speed) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    world.timestep = 1 / 960;
    try {
      const lane = new ShooterLane(world, player, true),
        feed = new ShooterFeedLab(world, player),
        frame = cornerFrame(player);
      const ball = spawnSteelBall(
        world,
        cornerPoint(frame, u, lane.side * 0.26, h),
      );
      ball.body.setLinvel(
        {
          x: lane.side * frame.right.x * speed,
          y: lane.side * frame.right.y * speed,
          z: lane.side * frame.right.z * speed,
        },
        true,
      );
      let furthest = -Infinity;
      for (let i = 0; i < 160; i++) {
        world.step();
        const p = ball.body.translation();
        furthest = Math.max(
          furthest,
          lane.side *
            ((p.x - frame.origin.x) * frame.right.x +
              (p.y - frame.origin.y) * frame.right.y +
              (p.z - frame.origin.z) * frame.right.z),
        );
      }
      expect(furthest).toBeLessThan(0.33);
      expect(feed.gate.openness).toBe(0);
    } finally {
      fixture.dispose();
    }
  },
  30000,
);

it.each([1, 2, 3, 4] as const)(
  "does not drive the side-feed striker into an unrelated ball at corner %s",
  (player) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    world.timestep = 1 / 960;
    try {
      const lane = new ShooterLane(world, player, true);
      const feed = new ShooterFeedLab(world, player),
        frame = cornerFrame(player);
      feed.gate.requestOpen(true);
      for (let i = 0; i < 200; i++) {
        feed.gate.step(world.timestep, []);
        world.step();
      }
      const target = spawnSteelBall(world, feed.ballStart);
      const obstacle = spawnSteelBall(
        world,
        cornerPoint(frame, 0.194, lane.side * 0.3, 0.0235),
      );
      obstacle.body.setBodyType(
        RAPIER.RigidBodyType.KinematicPositionBased,
        true,
      );
      const sweeps = () =>
        [target.body, obstacle.body].map((body) => {
          const from = body.translation(),
            v = body.linvel(),
            dt = world.timestep;
          return {
            from,
            to: {
              x: from.x + v.x * dt,
              y: from.y + v.y * dt,
              z: from.z + v.z * dt,
            },
            radius: 0.0135,
          };
        });
      feed.pusher.stage();
      for (let i = 0; i < 1000 && feed.pusher.phase !== "staged"; i++) {
        const balls = sweeps();
        feed.pusher.step(world.timestep, balls, balls[0]);
        world.step();
      }
      expect(feed.pusher.phase).toBe("staged");
      feed.pusher.drive();
      const before = feed.pusher.body.translation();
      let blocked = false;
      for (let i = 0; i < 200; i++) {
        const balls = sweeps();
        const stopped = feed.pusher.step(world.timestep, balls, balls[0]);
        blocked ||= stopped;
        world.step();
      }
      const after = feed.pusher.body.translation();
      expect(blocked).toBe(true);
      expect(
        Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z),
      ).toBeLessThan(0.001);
      expect(
        feed.pusher.collider.contactCollider(obstacle.collider, 0),
      ).toBeNull();
      world.removeRigidBody(obstacle.body);
      for (let i = 0; i < 960 * 3 && feed.pusher.phase !== "parked"; i++) {
        const from = target.body.translation(),
          v = target.body.linvel(),
          dt = world.timestep;
        const sweep = {
          from,
          to: {
            x: from.x + v.x * dt,
            y: from.y + v.y * dt,
            z: from.z + v.z * dt,
          },
          radius: 0.0135,
        };
        feed.pusher.step(dt, [sweep], sweep);
        world.step();
      }
      expect(feed.pusher.phase).toBe("parked");
      const p = target.body.translation();
      const s =
        (p.x - frame.origin.x) * frame.right.x +
        (p.y - frame.origin.y) * frame.right.y +
        (p.z - frame.origin.z) * frame.right.z;
      expect(lane.side * s).toBeLessThan(0.292);
    } finally {
      fixture.dispose();
    }
  },
);

it.each([1, 2, 3, 4] as const)(
  "tests the experimental side feed beside the existing machine at corner %s",
  (player) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const world = game.world,
        lane = game.lanes[player - 1],
        frame = cornerFrame(player);
      for (const ball of existingGameBalls(world))
        world.removeRigidBody(ball.body);
      const segments = lane.outerRailSegments;
      const feed = game.feeds[player - 1];
      const own = new Set(
        [...feed.fixed, feed.gate.collider, feed.pusher.collider].map(
          (part) => part.handle,
        ),
      );
      const existing: RAPIER.Collider[] = [];
      world.forEachCollider((collider) => {
        if (!own.has(collider.handle)) existing.push(collider);
      });
      const overlaps = new Map<string, object>();
      const checkHardware = () => {
        for (const [index, part] of [
          ...feed.fixed,
          feed.gate.collider,
          feed.pusher.collider,
        ].entries())
          for (const other of existing) {
            // The floor and the ends of the two static rails deliberately
            // overlap their matching static lane pieces at the joined seams.
            if (
              (index === 0 && other.handle === segments[0].handle) ||
              (index === 1 && other.handle === segments[1].handle)
            )
              continue;
            const contact = part.contactCollider(other, 0);
            if (contact && contact.distance < -0.0001)
              overlaps.set(`${index}:${other.handle}`, {
                index,
                depth: -contact.distance,
                other: other.translation(),
              });
          }
        for (const [index, moving] of [
          feed.gate.collider,
          feed.pusher.collider,
        ].entries()) {
          for (const [fixedIndex, fixed] of feed.fixed.entries()) {
            const contact = moving.contactCollider(fixed, 0);
            if (contact && contact.distance < -0.0001)
              overlaps.set(`moving-${index}:fixed-${fixedIndex}`, {
                index,
                fixedIndex,
                depth: -contact.distance,
              });
          }
        }
        const movingContact = feed.gate.collider.contactCollider(
          feed.pusher.collider,
          0,
        );
        if (movingContact && movingContact.distance < -0.0001)
          overlaps.set("gate:pusher", { depth: -movingContact.distance });
      };
      feed.gate.requestOpen(true);
      for (let i = 0; i < 240; i++) {
        feed.gate.step(world.timestep, []);
        world.step();
        if (i % 16 === 0) checkHardware();
      }
      const ball = spawnSteelBall(world, feed.ballStart);
      feed.pusher.stage();
      let drove = false,
        contacted = false;
      for (let i = 0; i < 960 * 4; i++) {
        const from = ball.body.translation(),
          v = ball.body.linvel(),
          dt = world.timestep;
        const sweep = {
          from,
          to: {
            x: from.x + v.x * dt,
            y: from.y + v.y * dt,
            z: from.z + v.z * dt,
          },
          radius: 0.0135,
        };
        if (!drove && feed.pusher.phase === "staged") {
          feed.pusher.drive();
          drove = true;
        }
        feed.pusher.step(dt, [sweep], sweep);
        feed.gate.step(dt, [sweep]);
        world.step();
        if (i % 16 === 0) checkHardware();
        world.contactPair(feed.pusher.collider, ball.collider, (manifold) => {
          if (manifold.numSolverContacts()) contacted = true;
        });
      }
      const p = ball.body.translation(),
        d = {
          x: p.x - frame.origin.x,
          y: p.y - frame.origin.y,
          z: p.z - frame.origin.z,
        };
      const u =
          d.x * frame.inward.x + d.y * frame.inward.y + d.z * frame.inward.z,
        s = d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z;
      if (process.env.FEED_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            u,
            s,
            p,
            phase: feed.pusher.phase,
            contacted,
            fixture: "machine",
          }) + "\n",
        );
      if (process.env.FEED_TRACE_COLLISIONS)
        process.stderr.write(
          JSON.stringify({ player, overlaps: [...overlaps.values()] }) + "\n",
        );
      expect([...overlaps.values()]).toEqual([]);
      expect(contacted).toBe(true);
      expect(Math.abs(s - lane.side * 0.26)).toBeLessThan(0.02);
      expect(u).toBeGreaterThan(0.06);
      expect(u).toBeLessThan(0.16);
      checkPhysicalLaunch(world, lane, feed, ball.body);
    } finally {
      game.dispose();
    }
  },
  30000,
);
