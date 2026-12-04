import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";
beforeAll(async () => {
  await RAPIER.init();
});
it("clears the reviewed drop-bank resting sample in the actual game loop at all seats", () => {
  for (const player of [1, 2, 3, 4] as const) {
    const game = new GameSimulation(player, 1, 144);
    try {
      game.start();
      for (let i = 0; i < 400; i++) expect(game.step()).toBe(true);
      const ball = game.getBallBodies()[0],
        p = cornerPoint(cornerFrame(player), 0.59, 0.095);
      p.y = crownHeight(p.x, p.z) + 0.014;
      ball.body.setTranslation(p, true);
      ball.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      ball.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      for (let i = 0; i < 2400 && game.rules.match.phase === "running"; i++)
        game.step();
      expect(game.rules.match.phase).toBe("running");
      expect(game.recoveryLog).toEqual([]);
      const current = game
        .getBallBodies()
        .find((b) => b.id === ball.id)
        ?.body.translation();
      expect(
        current &&
          Math.hypot(current.x - p.x, current.y - p.y, current.z - p.z),
      ).toBeGreaterThan(0.02);
    } finally {
      game.dispose();
    }
  }
}, 60000);
