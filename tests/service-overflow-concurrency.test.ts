import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { cornerFrame } from "../src/table/corners";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([
  {
    name: "holds conflicting low shots",
    layout: { u: 0.24, s: 0.43, h: 0.0735 },
    completes: false,
  },
  {
    name: "separates raised shots",
    layout: { u: 0.23, s: 0.42, h: 0.2235 },
    completes: true,
  },
  {
    name: "separates sheltered inner shots",
    layout: { u: 0.3, s: 0.32, h: 0.2235 },
    completes: true,
  },
])(
  "$name",
  ({ layout, completes }) => {
    const game = new GameSimulation(null, 4, 144, 0, 4, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const pockets = game.serviceTrays.map(
        (tray) => new ServiceOverflowLab(tray, layout),
      );
      const balls = pockets.map((pocket, index) => ({
        id: `overflow-${index}`,
        ...spawnSteelBall(game.world, pocket.ballStart),
      }));
      const sweeps = () =>
        balls.map(({ body }) => {
          const from = body.translation(),
            v = body.linvel(),
            dt = game.world.timestep;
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
      for (let step = 0; step < 200; step++) game.world.step();
      for (const pocket of pockets) pocket.gate.requestOpen(true);
      for (let step = 0; step < 30 * game.microsteps; step++) {
        const all = sweeps();
        for (const pocket of pockets)
          pocket.gate.step(game.world.timestep, all);
        game.world.step();
      }
      for (const [index, pocket] of pockets.entries()) {
        expect(pocket.gate.openness).toBeGreaterThan(0.999);
        pocket.pusher.begin(balls[index]);
      }
      const crossed = [false, false, false, false];
      let minimumBallDistance = Infinity;
      for (
        let step = 0;
        step < 360 * game.microsteps &&
        pockets.some((pocket) => pocket.pusher.position < 0.0549);
        step++
      ) {
        for (const pocket of pockets)
          pocket.pusher.step(game.world.timestep, balls);
        game.world.step();
        for (let i = 0; i < balls.length; i++)
          for (let j = i + 1; j < balls.length; j++) {
            const a = balls[i].body.translation(),
              b = balls[j].body.translation();
            minimumBallDistance = Math.min(
              minimumBallDistance,
              Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
            );
          }
        for (const [index, ball] of balls.entries()) {
          const frame = cornerFrame((index + 1) as 1 | 2 | 3 | 4);
          const p = ball.body.translation(),
            d = {
              x: p.x - frame.origin.x,
              y: p.y - frame.origin.y,
              z: p.z - frame.origin.z,
            };
          const dot = (v: typeof d) => d.x * v.x + d.y * v.y + d.z * v.z;
          const side = index === 0 || index === 2 ? 1 : -1;
          crossed[index] ||=
            dot(frame.inward) > layout.u + 0.0415 &&
            Math.abs(side * dot(frame.right) - layout.s) < 0.012 &&
            dot(frame.normal) > layout.h - 0.0135 &&
            dot(frame.normal) < layout.h + 0.0365;
        }
        if (step % 4 === 0)
          for (const [index, pocket] of pockets.entries())
            for (const [otherIndex, other] of pockets.entries()) {
              for (const part of [
                ...other.fixed,
                other.gate.collider,
                ...(index === otherIndex ? [] : [other.pusher.collider]),
              ]) {
                if (
                  !pocket.pusher.collider.intersectsShape(
                    part.shape,
                    part.translation(),
                    part.rotation(),
                  )
                )
                  continue;
                expect(
                  pocket.pusher.collider.contactCollider(part, 0.001)
                    ?.distance ?? -Infinity,
                ).toBeGreaterThanOrEqual(-0.00001);
              }
            }
      }
      expect(crossed).toEqual([completes, completes, completes, completes]);
      for (const pocket of pockets)
        if (completes) expect(pocket.pusher.position).toBeGreaterThan(0.0549);
        else expect(pocket.pusher.position).toBeLessThan(0.0549);
      expect(minimumBallDistance).toBeGreaterThan(0.026);
    } finally {
      game.dispose();
    }
  },
  30000,
);
