import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildCrossoverUpstreamGuard } from "../src/physics/crossover-upstream-guard";
import { buildReturnLab } from "../src/physics/return-lab";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";

beforeAll(async () => {
  await RAPIER.init();
});

it("samples four upstream guard strokes against the table and routes", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world;
    world.timestep = 1 / 480;
    new CrossoverLab(world, {
      continuousInlets: true,
      inletCoverFraction: 0.95,
    });
    for (const player of [1, 2, 3, 4] as const) {
      const sx = player === 1 || player === 4 ? -1 : 1,
        sz = player <= 2 ? -1 : 1;
      buildReturnLab(world, player);
      buildCrossfireExitLab(world, player, true);
      new ForkLab(
        world,
        Math.PI / 60,
        new PlanarFrame(
          { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
          sx < 0 ? 0 : Math.PI,
        ),
        COMPACT_FORK,
      );
      new CrossfireBoosterLab(world, player);
    }
    const existing: RAPIER.Collider[] = [];
    world.forEachCollider((collider) => existing.push(collider));
    const guards = ([1, 2, 3, 4] as const).map((player) =>
      buildCrossoverUpstreamGuard(world, player),
    );
    for (const guard of guards) guard.requestOpen(true);
    for (let step = 0; step <= 55; step++) {
      for (const guard of guards) {
        const overlaps = [...existing, ...guards.map((g) => g.collider)].filter(
          (other) =>
            other.handle !== guard.collider.handle &&
            guard.collider.intersectsShape(
              other.shape,
              other.translation(),
              other.rotation(),
            ),
        );
        if (process.env.PACKING_TRACE && overlaps.length)
          process.stderr.write(
            JSON.stringify({
              step,
              position: guard.collider.translation(),
              overlaps: overlaps.map((c) => ({
                position: c.translation(),
                shape: c.shape.type,
              })),
            }) + "\n",
          );
        expect(overlaps).toEqual([]);
      }
      for (const guard of guards) guard.step(world.timestep, []);
      world.step();
    }
  } finally {
    game.dispose();
  }
}, 30000);
