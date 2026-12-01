import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { MATCH_TICKS } from "../src/core/clock";
import { GameSimulation } from "../src/simulation/game";

beforeAll(async () => {
  await RAPIER.init();
});

// Lifecycle coverage only. This unattended run does not replace the separate
// successful multiball, eight-ball pressure, performance, or human gates.
it.each([144, 0, 1, 2, 3, 4, 5, 6, 7, 8])(
  "completes an unattended physical match with seed %s without recovery",
  (seed) => {
    const game = new GameSimulation(null, 4, seed, seed % 4);
    try {
      game.start();
      while (
        game.rules.match.phase === "running" &&
        game.rules.match.tick < MATCH_TICKS
      )
        game.step();
      expect(
        game.rules.match.phase,
        game.faultMessage ?? "match ended early",
      ).toBe("results");
      expect(game.rules.match.tick).toBe(MATCH_TICKS);
      expect(game.recoveryLog).toEqual([]);
    } finally {
      game.dispose();
    }
  },
  180000,
);
