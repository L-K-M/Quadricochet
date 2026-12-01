import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { drainCrossing } from "../src/physics/drains";
beforeAll(async () => {
  await RAPIER.init();
});
it("contains a fast oblique drain crossing in each physical sump", () => {
  const game = new GameSimulation();
  try {
    const balls = ([1, 2, 3, 4] as const).map((player) => {
      const f = cornerFrame(player),
        p = cornerPoint(f, -0.0175, -0.02, 0.025),
        physics = spawnSteelBall(game.world, p);
      physics.body.setLinvel(
        {
          x: 4 * f.right.x - 6 * f.normal.x,
          y: 4 * f.right.y - 6 * f.normal.y,
          z: 4 * f.right.z - 6 * f.normal.z,
        },
        true,
      );
      return { player, ...physics, crossed: false, minY: Infinity };
    });
    for (let i = 0; i < 1920; i++) {
      const previous = balls.map((b) => b.body.translation());
      game.world.step();
      for (let j = 0; j < balls.length; j++) {
        const p = balls[j].body.translation();
        balls[j].crossed ||=
          drainCrossing(previous[j], p, balls[j].player) !== null;
        balls[j].minY = Math.min(balls[j].minY, p.y);
      }
    }
    for (const ball of balls) {
      expect(ball.crossed).toBe(true);
      expect(ball.minY).toBeGreaterThan(-0.25);
    }
  } finally {
    game.dispose();
  }
});
