import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildReturnLab } from "../src/physics/return-lab";
import { curvedTrackCover } from "../src/physics/curved-track";
import type { PlayerId } from "../src/core/scoring";

beforeAll(async () => {
  await RAPIER.init();
});
it("packs all return troughs around the current physical table and crossover", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world;
    new CrossoverLab(world, { continuousInlets: true });
    const existing: RAPIER.Collider[] = [];
    world.forEachCollider((collider) => existing.push(collider));
    const returns: RAPIER.Collider[] = [];
    for (const player of [1, 2, 3, 4] as PlayerId[]) {
      const part = buildReturnLab(world, player);
      const cover = curvedTrackCover(part);
      const own = cover ? [part, cover] : [part];
      const collisions = [...existing, ...returns].filter((other) =>
        own.some((surface) =>
          surface.intersectsShape(
            other.shape,
            other.translation(),
            other.rotation(),
          ),
        ),
      );
      if (process.env.PACKING_TRACE && collisions.length)
        process.stderr.write(
          JSON.stringify({
            player,
            collisions: collisions.map((c) => ({
              handle: c.handle,
              shape: c.shape.type,
              position: c.translation(),
            })),
          }) + "\n",
        );
      expect(collisions).toEqual([]);
      returns.push(...own);
    }
  } finally {
    game.dispose();
  }
}, 30000);
