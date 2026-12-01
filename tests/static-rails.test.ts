import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { staticRailColliders } from "../src/ui/static-rails";

beforeAll(async () => {
  await RAPIER.init();
});

describe("static rails drawn by the game view", () => {
  // The same constructor arguments the game view uses for practice and for
  // the opt-in overflow configuration.
  const configurations: [string, () => GameSimulation][] = [
    ["practice", () => new GameSimulation(1, 1, 144, 0, 4, false, false)],
    ["competitive", () => new GameSimulation(null, 4, 144, 0, 4, false, false)],
    ["overflow", () => new GameSimulation(null, 4, 144, 1, 4, true, true)],
  ];
  for (const [name, create] of configurations)
    it(`are drawable cuboids in the ${name} table`, () => {
      const game = create();
      try {
        // Collider-free kickers are present and must not reach the renderer.
        expect(game.kickers.some((kicker) => kicker.collider === null)).toBe(
          true,
        );
        const rails = staticRailColliders(game);
        expect(rails.length).toBeGreaterThan(0);
        for (const rail of rails) expect(rail.halfExtents()).not.toBeNull();
        const kickerHandles = game.kickers.flatMap((kicker) =>
          kicker.collider ? [kicker.collider.handle] : [],
        );
        expect(kickerHandles.length).toBeGreaterThan(0);
        for (const handle of kickerHandles)
          expect(rails.some((rail) => rail.handle === handle)).toBe(true);
      } finally {
        game.dispose();
      }
    });

  it("requires a physical collider where one is needed", () => {
    const game = new GameSimulation(1, 1, 144);
    try {
      const free = game.kickers.find((kicker) => kicker.collider === null)!;
      expect(() => free.requireCollider()).toThrow(/collider-free/);
      const physical = game.kickers.find((kicker) => kicker.collider)!;
      expect(physical.requireCollider()).toBe(physical.collider);
    } finally {
      game.dispose();
    }
  });
});
