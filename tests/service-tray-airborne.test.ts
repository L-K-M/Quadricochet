import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { cornerFrame, cornerPoint } from "../src/table/corners";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  ([1, 2, 3, 4] as const).flatMap((seat) =>
    [0.275, 0.285, 0.295].flatMap((u) =>
      [0.337, 0.35, 0.363].flatMap((s) =>
        [2, 12].map((speed) => [seat, u, s, speed] as const),
      ),
    ),
  ),
)(
  "keeps a descending ball out of tray %s at u=%s s=%s speed=%s",
  (seat, u, s, speed) => {
    const game = new GameSimulation(null, 4, 144, 0, 4, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const frame = cornerFrame(seat),
        side = seat === 1 || seat === 3 ? 1 : -1;
      const ball = spawnSteelBall(
        game.world,
        cornerPoint(frame, u, side * s, 0.3),
      );
      ball.body.setLinvel(
        {
          x: -speed * frame.normal.x,
          y: -speed * frame.normal.y,
          z: -speed * frame.normal.z,
        },
        true,
      );
      let entered = false;
      for (let i = 0; i < 960; i++) {
        game.world.step();
        const p = ball.body.translation(),
          d = {
            x: p.x - frame.origin.x,
            y: p.y - frame.origin.y,
            z: p.z - frame.origin.z,
          };
        const u =
          d.x * frame.inward.x + d.y * frame.inward.y + d.z * frame.inward.z;
        const s =
          side *
          (d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z);
        const h =
          d.x * frame.normal.x + d.y * frame.normal.y + d.z * frame.normal.z;
        if (u > 0.265 && u < 0.31 && s > 0.33 && s < 0.375 && h < 0.055)
          entered = true;
      }
      expect(entered).toBe(false);
    } finally {
      game.dispose();
    }
  },
  30000,
);
