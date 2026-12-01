import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildReturnLab } from "../src/physics/return-lab";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import type { PlayerId } from "../src/core/scoring";

beforeAll(async () => {
  await RAPIER.init();
});
it("packs the continued discharge around the actual table and other routes", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world;
    const tableHandles = new Set<number>();
    world.forEachCollider((c) => tableHandles.add(c.handle));
    const cross = new CrossoverLab(world, { continuousInlets: true });
    const returns: RAPIER.Collider[] = [];
    const boosters: CrossfireBoosterLab[] = [];
    const players = [1, 2, 3, 4] as PlayerId[];
    for (const player of players) {
      const sx = player === 1 || player === 4 ? -1 : 1,
        sz = player <= 2 ? -1 : 1;
      returns.push(buildReturnLab(world, player));
      new ForkLab(
        world,
        Math.PI / 60,
        new PlanarFrame(
          { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
          sx < 0 ? 0 : Math.PI,
        ),
        COMPACT_FORK,
      );
      boosters.push(new CrossfireBoosterLab(world, player));
    }
    const existing: RAPIER.Collider[] = [];
    world.forEachCollider((c) => existing.push(c));
    const extensions: RAPIER.Collider[] = [];
    for (const player of players) {
      const part = buildCrossfireExitLab(world, player, true);
      const seam = new Set(
        cross.outletTracks[player - 1].map((p) => p.collider.handle),
      );
      // Its own gate crosses the trough to hold a ball; its support plate joins
      // the trough floor. Other corners' boosters remain collision obstacles.
      seam.add(boosters[player - 1].gate.collider.handle);
      seam.add(boosters[player - 1].support.handle);
      const overlaps = [...existing, ...extensions].filter(
        (other) =>
          !seam.has(other.handle) &&
          part.intersectsShape(
            other.shape,
            other.translation(),
            other.rotation(),
          ),
      );
      if (process.env.PACKING_TRACE && overlaps.length)
        process.stderr.write(
          JSON.stringify({
            player,
            overlaps: overlaps.map((c) => ({
              position: c.translation(),
              shape: c.shape.type,
              isReturn: returns.includes(c),
              table: tableHandles.has(c.handle),
            })),
          }) + "\n",
        );
      expect(overlaps).toEqual([]);
      extensions.push(part);
    }
  } finally {
    game.dispose();
  }
}, 30000);
