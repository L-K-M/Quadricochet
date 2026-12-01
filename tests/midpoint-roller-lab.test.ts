import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { MidpointRollerLab } from "../src/physics/midpoint-roller-lab";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { drainCrossing } from "../src/physics/drains";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([2, 4])(
  "returns midpoint roller balls to open play at %s microsteps",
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
    );
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const labs = [
        new MidpointRollerLab(game.world, -1, game.kickers[0], {
          support: game.crownCollider,
          centerImpulse: Number(process.env.MIDPOINT_CENTER_IMPULSE ?? 0.3),
        }),
        new MidpointRollerLab(game.world, 1, game.kickers[1], {
          support: game.crownCollider,
          centerImpulse: Number(process.env.MIDPOINT_CENTER_IMPULSE ?? 0.3),
        }),
      ];
      const balls = ([-1, 1] as const).flatMap((side) =>
        ([-1, 1] as const).map((end) => ({
          id: `midpoint-${side}-${end}`,
          ...spawnSteelBall(game.world, {
            x: side * 1.1738,
            y: 0.0588,
            z: end * 0.062,
          }),
          clear: 0,
          entered: false,
          pulsed: false,
          escaped: false,
          drained: false,
          minX: Infinity,
          minZ: Infinity,
          maxZ: -Infinity,
          pulses: 0,
          stepsAfterEscape: -1,
          earlyReturnPulses: 0,
        })),
      );
      game.world.propagateModifiedBodyPositionsToColliders();
      for (const ball of balls) {
        const overlaps: object[] = [];
        game.world.forEachCollider((other) => {
          if (other.handle === ball.collider.handle) return;
          const a = other.contactCollider(ball.collider, 0),
            b = ball.collider.contactCollider(other, 0);
          if (a && b && a.distance < -0.0001 && b.distance < -0.0001)
            overlaps.push({
              handle: other.handle,
              position: other.translation(),
              depth: Math.max(a.distance, b.distance),
              normal: a.normal1,
              point: a.point1,
            });
        });
        expect(overlaps, `${ball.id} initial penetration`).toEqual([]);
      }
      for (let step = 0; step < 7200 * microsteps; step++) {
        const previous = balls.map((ball) =>
          ball.drained ? null : ball.body.translation(),
        );
        game.world.step();
        const fired = new Set<string>();
        for (const lab of labs) {
          const kicker = lab.center;
          const before = kicker.replayState().coil.nextTick;
          lab.step(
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
          ball.minX = Math.min(ball.minX, Math.abs(p.x));
          ball.minZ = Math.min(ball.minZ, p.z);
          ball.maxZ = Math.max(ball.maxZ, p.z);
          if (fired.has(ball.id)) {
            if (process.env.MIDPOINT_TRACE_STEPS)
              process.stderr.write(
                JSON.stringify({
                  step,
                  id: ball.id,
                  p,
                  v: ball.body.linvel(),
                }) + "\n",
              );
            ball.pulses++;
            if (
              ball.stepsAfterEscape >= 0 &&
              ball.stepsAfterEscape < 1200 * microsteps
            )
              ball.earlyReturnPulses++;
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
          if (!ball.escaped && ball.clear >= 240 * microsteps) {
            ball.escaped = true;
            ball.stepsAfterEscape = 0;
          } else if (ball.stepsAfterEscape >= 0) {
            ball.stepsAfterEscape++;
          }
          ball.drained ||= ([1, 2, 3, 4] as const).some(
            (seat) => drainCrossing(previous[i]!, p, seat) !== null,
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
        if (process.env.MIDPOINT_TRACE)
          process.stderr.write(
            JSON.stringify({
              microsteps,
              id: ball.id,
              minX: ball.minX,
              minZ: ball.minZ,
              maxZ: ball.maxZ,
              pulses: ball.pulses,
              earlyReturnPulses: ball.earlyReturnPulses,
              escaped: ball.escaped,
              drained: ball.drained,
              position: ball.drained ? null : ball.body.translation(),
              rail: labs
                .find((lab) => ball.id.startsWith(`midpoint-${lab.side}-`))
                ?.replayState(),
            }) + "\n",
          );
      }
      for (const ball of balls) {
        expect(ball.drained, `${ball.id} drained`).toBe(false);
        expect(ball.escaped, `${ball.id} did not reach open play`).toBe(true);
        expect(
          ball.earlyReturnPulses,
          `${ball.id} returned to repeated kicks`,
        ).toBeLessThan(2);
      }
    } finally {
      game.dispose();
    }
  },
  90000,
);
