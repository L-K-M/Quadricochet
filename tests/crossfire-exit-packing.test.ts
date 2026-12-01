import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildReturnLab } from "../src/physics/return-lab";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import type { PlayerId } from "../src/core/scoring";

beforeAll(async () => {
  await RAPIER.init();
});
it("packs crossfire outlets against the table, returns and other outlets", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world,
      cross = new CrossoverLab(world, { continuousInlets: true });
    const players = [1, 2, 3, 4] as PlayerId[];
    const returns = players.map((p) => buildReturnLab(world, p));
    const existing: RAPIER.Collider[] = [];
    world.forEachCollider((c) => existing.push(c));
    const exits: RAPIER.Collider[] = [];
    for (const player of players) {
      const part = buildCrossfireExitLab(world, player);
      const seam = new Set(
        cross.outletTracks[player - 1].map((p) => p.collider.handle),
      );
      const collisions = [...existing, ...exits].filter(
        (other) =>
          !seam.has(other.handle) &&
          part.intersectsShape(
            other.shape,
            other.translation(),
            other.rotation(),
          ),
      );
      if (process.env.PACKING_TRACE && collisions.length)
        process.stderr.write(
          JSON.stringify({
            player,
            collisions: collisions.map((c) => ({
              handle: c.handle,
              isReturn: returns.includes(c),
              shape: c.shape.type,
              position: c.translation(),
            })),
          }) + "\n",
        );
      expect(collisions).toEqual([]);
      exits.push(part);
    }
  } finally {
    game.dispose();
  }
}, 30000);
