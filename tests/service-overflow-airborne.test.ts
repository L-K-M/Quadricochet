import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  [
    { u: 0.24, s: 0.43, h: 0.0735 },
    { u: 0.23, s: 0.42, h: 0.2235 },
  ].flatMap((layout) =>
    ([1, 2, 3, 4] as const).flatMap((seat) =>
      [0, 2, 6, 12].flatMap((speed) =>
        [-0.01, 0, 0.01].map(
          (offset) => [layout, seat, speed, offset] as const,
        ),
      ),
    ),
  ),
)(
  "keeps a sampled airborne ball out of closed overflow %j seat %s at %s m/s and offset %s",
  (layout, seat, speed, offset) => {
    const game = new GameSimulation(null, 4, 144, 0, 4, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const pocket = new ServiceOverflowLab(
        game.serviceTrays[seat - 1],
        layout,
      );
      const frame = cornerFrame(seat),
        side = seat === 1 || seat === 3 ? 1 : -1;
      const start = cornerPoint(
        frame,
        layout.u + offset,
        side * layout.s,
        layout.h + 0.1465,
      );
      const ball = spawnSteelBall(game.world, start);
      ball.body.setLinvel(
        {
          x: -frame.normal.x * speed,
          y: -frame.normal.y * speed,
          z: -frame.normal.z * speed,
        },
        true,
      );
      for (let step = 0; step < 240 * game.microsteps; step++) {
        game.world.step();
        const p = ball.body.translation();
        const d = {
          x: p.x - frame.origin.x,
          y: p.y - frame.origin.y,
          z: p.z - frame.origin.z,
        };
        const dot = (axis: typeof d) =>
          d.x * axis.x + d.y * axis.y + d.z * axis.z;
        const u = dot(frame.inward),
          s = side * dot(frame.right),
          h = dot(frame.normal);
        expect(
          Math.abs(u - layout.u) < 0.015 &&
            Math.abs(s - layout.s) < 0.015 &&
            h > layout.h - 0.0285 &&
            h < layout.h + 0.068,
        ).toBe(false);
      }
      expect(pocket.gate.openness).toBeLessThan(0.001);
    } finally {
      game.dispose();
    }
  },
  30000,
);
