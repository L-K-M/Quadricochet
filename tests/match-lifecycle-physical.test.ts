import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { MATCH_TICKS } from "../src/core/clock";
import { GameSimulation } from "../src/simulation/game";
beforeAll(async () => {
  await RAPIER.init();
});
it("runs a seeded unattended physical match to Results with no service recovery", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    game.start();
    while (
      game.rules.match.phase === "running" &&
      game.rules.match.tick < MATCH_TICKS
    )
      game.step();
    expect(game.rules.match.phase).toBe("results");
    expect(game.rules.match.tick).toBe(MATCH_TICKS);
    expect(game.recoveryLog).toEqual([]);
  } finally {
    game.dispose();
  }
}, 60000);
