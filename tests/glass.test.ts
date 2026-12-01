import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import {
  BALL_RADIUS,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
beforeAll(async () => {
  await RAPIER.init();
});
it("contains a 12 m/s airborne ball at the cabinet glass", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const ball = spawnSteelBall(game.world, { x: 0.7, y: 0.3, z: 0.1 });
    ball.body.setLinvel({ x: 0, y: 12, z: 0 }, true);
    let maximum = -Infinity,
      bounced = false;
    for (let i = 0; i < 80; i++) {
      game.world.step();
      maximum = Math.max(maximum, ball.body.translation().y);
      bounced ||= ball.body.linvel().y < 0;
    }
    expect(maximum).toBeLessThanOrEqual(0.45 - BALL_RADIUS + 0.002);
    expect(bounced).toBe(true);
  } finally {
    game.dispose();
  }
});
