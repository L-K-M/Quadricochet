import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  createCrownWorld,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
import { ShooterLane } from "../src/physics/shooter-lane";
import { ShooterFeedLab } from "../src/physics/shooter-feed-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  [2, 4].flatMap((rate) =>
    [0, 0.003, 0.006].flatMap((du) =>
      [-0.004, 0, 0.004].flatMap((ds) =>
        [-0.1, 0, 0.1].map((speed) => [rate, du, ds, speed] as const),
      ),
    ),
  ),
)(
  "retains four feeder balls at %s microsteps, offset %s/%s, sideways speed %s",
  (rate, du, ds, speed) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    world.timestep = 1 / (240 * rate);
    try {
      const balls = ([1, 2, 3, 4] as const).map((player) => {
        new ShooterLane(world, player, true);
        const feed = new ShooterFeedLab(world, player, {
          lowerWallEnd: 0.395,
          outerCurb: true,
        });
        const frame = cornerFrame(player),
          side = player === 1 || player === 3 ? 1 : -1;
        const ball = spawnSteelBall(
          world,
          cornerPoint(frame, 0.194 + du, side * (0.38 + ds), 0.0235),
        );
        ball.body.setLinvel(
          {
            x: side * frame.right.x * speed,
            y: side * frame.right.y * speed,
            z: side * frame.right.z * speed,
          },
          true,
        );
        expect(feed.fixed[0].isValid()).toBe(true);
        return { player, ...ball };
      });
      for (let step = 0; step < 960 * rate; step++) {
        world.step();
        for (const ball of balls) {
          const p = ball.body.translation(),
            frame = cornerFrame(ball.player),
            side = ball.player === 1 || ball.player === 3 ? 1 : -1,
            d = {
              x: p.x - frame.origin.x,
              y: p.y - frame.origin.y,
              z: p.z - frame.origin.z,
            };
          const u =
              d.x * frame.inward.x +
              d.y * frame.inward.y +
              d.z * frame.inward.z,
            s =
              side *
              (d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z);
          expect(u).toBeGreaterThan(0.185);
          expect(u).toBeLessThan(0.255);
          expect(s).toBeGreaterThan(0.315);
          expect(s).toBeLessThan(0.405);
        }
      }
    } finally {
      fixture.dispose();
    }
  },
  30000,
);

it.each(
  [2, 4].flatMap((rate) =>
    ([undefined, 0.395] as const).map(
      (lowerWallEnd) => [rate, lowerWallEnd] as const,
    ),
  ),
)(
  "keeps a moving feeder ball supported at %s microsteps with wall end %s",
  (rate, lowerWallEnd) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    world.timestep = 1 / (240 * rate);
    try {
      const balls = ([1, 2, 3, 4] as const).map((player) => {
        new ShooterLane(world, player, true);
        new ShooterFeedLab(world, player, {
          lowerWallEnd,
          outerCurb: lowerWallEnd !== undefined,
        });
        const frame = cornerFrame(player),
          side = player === 1 || player === 3 ? 1 : -1;
        const ball = spawnSteelBall(
          world,
          cornerPoint(frame, 0.194, side * 0.38, 0.0235),
        );
        ball.body.setLinvel(
          {
            x: side * frame.right.x * 0.1,
            y: side * frame.right.y * 0.1,
            z: side * frame.right.z * 0.1,
          },
          true,
        );
        return ball;
      });
      world.propagateModifiedBodyPositionsToColliders();
      for (const ball of balls) {
        const overlaps: number[] = [];
        world.forEachCollider((other) => {
          if (other.handle === ball.collider.handle) return;
          const a = other.contactCollider(ball.collider, 0),
            b = ball.collider.contactCollider(other, 0);
          if (a && b && a.distance < -0.00005 && b.distance < -0.00005)
            overlaps.push(other.handle);
        });
        expect(overlaps).toEqual([]);
      }
      for (let step = 0; step < 960 * rate; step++) world.step();
      for (const ball of balls)
        expect(ball.body.translation().y).toBeGreaterThan(-0.3);
    } finally {
      fixture.dispose();
    }
  },
  30000,
);
