import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { GuideKickerLab } from "../src/physics/guide-kicker-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";
import { drainCrossing } from "../src/physics/drains";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  [2, 4].flatMap((microsteps) =>
    [
      [0, 0],
      [-0.01, 0.005],
      [0.01, -0.005],
      [-0.015, 0],
      [-0.005, 0],
      [0.005, 0],
      [0.015, 0],
      [0, -0.005],
      [0, 0.005],
      [-0.005, 0.005],
      [0.005, -0.005],
    ].map(([du, ds]) => [microsteps, du, ds] as const),
  ),
)(
  "physically releases four sampled guide pockets with the curb at %s microsteps, offset %s/%s",
  (microsteps, du, ds) => {
    const game = new GameSimulation(
      null,
      4,
      144,
      0,
      microsteps,
      false,
      false,
      true,
    );
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const guides = ([1, 2, 3, 4] as const).map(
        (player, index) =>
          new GuideKickerLab(
            game.world,
            player,
            game.barriers[[1, 2, 5, 6][index]],
          ),
      );
      const balls = ([1, 2, 3, 4] as const).map((player) => {
        const frame = cornerFrame(player),
          p = cornerPoint(
            frame,
            0.12 + du,
            game.lanes[player - 1].side * (0.32 + ds),
          );
        p.y = crownHeight(p.x, p.z) + 0.014;
        return {
          id: `fixture-${player}`,
          player,
          ...spawnSteelBall(game.world, p),
          escaped: false,
          clearSteps: 0,
          sustainedClear: false,
          drained: false,
          maxY: -Infinity,
        };
      });
      game.world.propagateModifiedBodyPositionsToColliders();
      for (const ball of balls) {
        const overlaps: number[] = [];
        game.world.forEachCollider((other) => {
          if (other.handle === ball.collider.handle) return;
          const a = other.contactCollider(ball.collider, 0),
            b = ball.collider.contactCollider(other, 0);
          if (a && b && a.distance < -0.0005 && b.distance < -0.0005)
            overlaps.push(other.handle);
        });
        expect(overlaps).toEqual([]);
      }
      const fired = new Map<string, number>();
      for (let step = 0; step < 7200 * microsteps; step++) {
        const previous = balls.map((b) => b.body.translation());
        game.world.step();
        for (const kicker of game.kickers)
          kicker.step(game.world, Math.floor(step / microsteps), balls);
        for (const guide of guides) {
          const event = guide.step(Math.floor(step / microsteps), balls);
          if (event)
            fired.set(event.ballId, (fired.get(event.ballId) ?? 0) + 1);
        }
        for (let i = 0; i < balls.length; i++) {
          const b = balls[i],
            p = b.body.translation(),
            frame = cornerFrame(b.player),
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
              game.lanes[b.player - 1].side *
              (d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z);
          // The shield ends at u=.265 and the angled guide reaches s=.501857.
          // A full sphere can exit beyond either end, with 1.5 mm margin.
          b.escaped ||= u > 0.3 || s > 0.516858;
          b.clearSteps =
            b.escaped && (u > 0.28 || s > 0.516858) ? b.clearSteps + 1 : 0;
          b.sustainedClear ||= b.clearSteps >= 240 * microsteps;
          b.drained ||= ([1, 2, 3, 4] as const).some(
            (seat) => drainCrossing(previous[i], p, seat) !== null,
          );
          b.maxY = Math.max(b.maxY, p.y);
          expect(Math.abs(p.x)).toBeLessThan(1.3);
          expect(Math.abs(p.z)).toBeLessThan(0.75);
          expect(p.y).toBeGreaterThan(-0.3);
          expect(p.y).toBeLessThan(0.45);
        }
      }
      for (const b of balls) {
        if (process.env.GUIDE_TRACE)
          process.stderr.write(
            JSON.stringify({
              microsteps,
              du,
              ds,
              player: b.player,
              escaped: b.escaped,
              sustainedClear: b.sustainedClear,
              drained: b.drained,
              pulses: fired.get(b.id) ?? 0,
              position: b.body.translation(),
            }) + "\n",
          );
        expect(fired.get(b.id)).toBeGreaterThan(0);
        expect((b.escaped && b.sustainedClear) || b.drained).toBe(true);
      }
    } finally {
      game.dispose();
    }
  },
  90000,
);
