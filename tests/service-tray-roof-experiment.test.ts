import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { cornerFrame, cornerPoint } from "../src/table/corners";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([1, 2, 3, 4] as const)(
  "evaluates a pitched transparent service cover at corner %s",
  (seat) => {
    const game = new GameSimulation(null, 4, 144, 0, 4, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const f = cornerFrame(seat),
        side = seat === 1 || seat === 3 ? 1 : -1;
      const roof = game.serviceTrays[seat - 1].roof;
      const intersections: object[] = [];
      game.world.forEachCollider((other) => {
        if (
          roof.handle === other.handle ||
          game.serviceTrays[seat - 1].fixed[6].handle === other.handle ||
          game.feeds[seat - 1].fixed[3].handle === other.handle ||
          other.isSensor() ||
          other.parent()?.isDynamic()
        )
          return;
        const c = roof.contactCollider(other, 0);
        if (c && c.distance < -0.0001)
          intersections.push({
            depth: c.distance,
            at: other.translation(),
            parts: game.serviceTrays.flatMap((tray, i) =>
              tray.fixed
                .map((part, j) =>
                  part.handle === other.handle ? `${i}:${j}` : null,
                )
                .filter(Boolean),
            ),
            feeds: game.feeds.flatMap((feed, i) =>
              feed.fixed
                .map((part, j) =>
                  part.handle === other.handle ? `${i}:${j}` : null,
                )
                .filter(Boolean),
            ),
          });
      });
      const ball = spawnSteelBall(
        game.world,
        cornerPoint(f, 0.285, side * 0.35, 0.3),
      );
      ball.body.setLinvel(
        { x: -2 * f.normal.x, y: -2 * f.normal.y, z: -2 * f.normal.z },
        true,
      );
      let entered = false;
      for (let i = 0; i < 1440; i++) {
        game.world.step();
        const t = ball.body.translation(),
          d = { x: t.x - f.origin.x, y: t.y - f.origin.y, z: t.z - f.origin.z };
        const u = d.x * f.inward.x + d.y * f.inward.y + d.z * f.inward.z,
          s = side * (d.x * f.right.x + d.y * f.right.y + d.z * f.right.z),
          h = d.x * f.normal.x + d.y * f.normal.y + d.z * f.normal.z;
        if (u > 0.265 && u < 0.31 && s > 0.33 && s < 0.375 && h < 0.055)
          entered = true;
      }
      expect(intersections).toEqual([]);
      expect(entered).toBe(false);
      const v = ball.body.linvel();
      expect(Math.hypot(v.x, v.y, v.z)).toBeGreaterThan(0.03);
    } finally {
      game.dispose();
    }
  },
  30000,
);
