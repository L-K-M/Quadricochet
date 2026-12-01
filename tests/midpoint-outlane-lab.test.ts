import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { drainCrossing } from "../src/physics/drains";
import { outlaneCrossing } from "../src/physics/outlane-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([2, 4])(
  "returns midpoint rail balls to open play with the outlane candidate at %s microsteps",
  (microsteps) => {
    const game = new GameSimulation(
      null,
      4,
      144,
      0,
      microsteps,
      false,
      false,
      true,
      true,
    );
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const balls = ([-1, 1] as const).flatMap((side) =>
        ([-1, 1] as const).map((end) => ({
          id: `midpoint-${side}-${end}`,
          ...spawnSteelBall(game.world, {
            x: side * 1.1745257,
            y: 0.0583,
            z: end * 0.0631455,
          }),
          clear: 0,
          entered: false,
          pulsed: false,
          escaped: false,
          drained: false,
        })),
      );
      game.world.propagateModifiedBodyPositionsToColliders();
      for (let step = 0; step < 7200 * microsteps; step++) {
        const previous = balls.map((ball) =>
          ball.drained ? null : ball.body.translation(),
        );
        game.world.step();
        const fired = new Set<string>();
        for (const kicker of game.kickers) {
          const before = kicker.replayState().coil.nextTick;
          kicker.step(
            game.world,
            Math.floor(step / microsteps),
            balls.filter((ball) => !ball.drained),
          );
          const after = kicker.replayState();
          if (after.coil.nextTick !== before && after.lastBallId)
            fired.add(after.lastBallId);
        }
        for (const [i, ball] of balls.entries()) {
          if (ball.drained) continue;
          const p = ball.body.translation();
          if (fired.has(ball.id)) {
            ball.pulsed = true;
            ball.entered = false;
            ball.clear = 0;
          }
          ball.entered ||=
            ball.pulsed &&
            Math.abs(p.x) < 0.9 &&
            Math.abs(p.z) < 0.2 &&
            p.y > 0 &&
            p.y < 0.45;
          if (Math.abs(p.x) >= 1.0 || Math.abs(p.z) >= 0.22)
            ball.entered = false;
          ball.clear =
            ball.entered && Math.abs(p.x) < 1.0 && Math.abs(p.z) < 0.22
              ? ball.clear + 1
              : 0;
          ball.escaped ||= ball.clear >= 240 * microsteps;
          ball.drained ||= ([1, 2, 3, 4] as const).some(
            (seat) =>
              drainCrossing(previous[i]!, p, seat) !== null ||
              outlaneCrossing(previous[i]!, p, seat) !== null,
          );
          if (ball.drained) {
            game.world.removeRigidBody(ball.body);
            continue;
          }
          expect(Math.abs(p.x)).toBeLessThan(1.3);
          expect(Math.abs(p.z)).toBeLessThan(0.75);
          expect(p.y).toBeGreaterThan(-0.3);
        }
      }
      for (const ball of balls) {
        if (process.env.MIDPOINT_OUTLANE_TRACE)
          process.stderr.write(
            JSON.stringify({
              id: ball.id,
              position: ball.body.isValid() ? ball.body.translation() : null,
              velocity: ball.body.isValid() ? ball.body.linvel() : null,
              pulsed: ball.pulsed,
              escaped: ball.escaped,
              drained: ball.drained,
            }) + "\n",
          );
      }
      for (const ball of balls) {
        expect(ball.drained, `${ball.id} drained`).toBe(false);
        expect(ball.escaped, `${ball.id} did not reach open play`).toBe(true);
      }
    } finally {
      game.dispose();
    }
  },
  90000,
);
