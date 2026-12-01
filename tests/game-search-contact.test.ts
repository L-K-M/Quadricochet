import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { BallSearchWatch } from "../src/core/ball-search";
import { CradleWatch } from "../src/core/cradle";

beforeAll(async () => {
  await RAPIER.init();
});

it("uses a physical search pulse for a stationary live ball without scoring", () => {
  const game = new GameSimulation(1, 1, 144);
  try {
    game.start();
    for (
      let i = 0;
      i < 1000 &&
      !game
        .getBallBodies()
        .some((ball) => game.rules.inventory.get(ball.id).state === "live");
      i++
    )
      game.step();
    const ball = game
      .getBallBodies()
      .find((item) => game.rules.inventory.get(item.id).state === "live")!;
    expect(ball).toBeDefined();
    const device = game.bumpers[0];
    game.world.gravity = { x: 0, y: 0, z: 0 };
    ball.body.setTranslation(
      { x: device.center.x + 0.0484, y: device.center.y, z: device.center.z },
      true,
    );
    ball.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    ball.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (let i = 0; i < 10; i++) game.world.step();
    ball.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    ball.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    const p = ball.body.translation(),
      watch = new BallSearchWatch();
    for (let i = 0; i < 1200; i++) watch.sample(p, 0, false, false);
    const internal = game as unknown as {
      searches: Map<
        string,
        { watch: BallSearchWatch; cradle: CradleWatch; searchAt: number | null }
      >;
      balls: Map<string, { lane: number | null }>;
      checkLiveBalls(tick: number): void;
    };
    internal.balls.get(ball.id)!.lane = null;
    internal.searches.set(ball.id, {
      watch,
      cradle: new CradleWatch(),
      searchAt: null,
    });
    const score = game.rules.ledger.score(1);
    internal.checkLiveBalls(game.rules.match.tick);
    expect(ball.body.linvel().x).toBeGreaterThan(0);
    expect(game.rules.ledger.score(1)).toBe(score);
    expect(game.recoveryLog).toEqual([]);
  } finally {
    game.dispose();
  }
});
