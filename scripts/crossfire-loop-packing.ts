import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildReturnLab } from "../src/physics/return-lab";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import { buildCrossfireLoopLab } from "../src/physics/crossfire-loop-lab";

// Static scout for a possible outlet to the direct-arrival candidate. Paths
// cross each other; this does not create metering, crossing guides, underpass
// clearance, a booster, or evidence that any ball can travel the route.
await RAPIER.init();
const game = new GameSimulation(null, 4, 144);
try {
  const world = game.world;
  const table = new Set<number>();
  world.forEachCollider((c) => table.add(c.handle));
  const junction = new CrossoverLab(world, { continuousInlets: true });
  const junctionParts = new Set<number>();
  world.forEachCollider((c) => {
    if (!table.has(c.handle)) junctionParts.add(c.handle);
  });
  const returns: RAPIER.Collider[] = [];
  for (const player of [1, 2, 3, 4] as const) {
    const sx = player === 1 || player === 4 ? -1 : 1;
    const sz = player <= 2 ? -1 : 1;
    returns.push(buildReturnLab(world, player));
    new ForkLab(
      world,
      Math.PI / 60,
      new PlanarFrame(
        { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
        sx < 0 ? 0 : Math.PI,
      ),
      COMPACT_FORK,
      player === 2 || player === 4,
    );
  }
  const existing: RAPIER.Collider[] = [];
  world.forEachCollider((c) => existing.push(c));
  const routes: RAPIER.Collider[] = [];
  const results: object[] = [];
  for (const player of [1, 2, 3, 4] as const) {
    const route = buildCrossfireLoopLab(world, player);
    const seam = new Set(
      junction.outletTracks[player - 1].map((p) => p.collider.handle),
    );
    const hits = [...existing, ...routes].filter(
      (other) =>
        !seam.has(other.handle) &&
        route.intersectsShape(
          other.shape,
          other.translation(),
          other.rotation(),
        ),
    );
    results.push({
      player,
      table: hits.filter((c) => table.has(c.handle)).length,
      junction: hits.filter((c) => junctionParts.has(c.handle)).length,
      returns: hits.filter((c) => returns.includes(c)).length,
      otherForks: hits.filter(
        (c) =>
          !table.has(c.handle) &&
          !junctionParts.has(c.handle) &&
          !returns.includes(c) &&
          !routes.includes(c),
      ).length,
      earlierRoutes: hits.filter((c) => routes.includes(c)).length,
    });
    routes.push(route);
  }
  process.stdout.write(JSON.stringify(results, null, 2) + "\n");
} finally {
  game.dispose();
}
