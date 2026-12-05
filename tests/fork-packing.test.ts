import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { COMPACT_FORK, ForkLab } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildReturnLab } from "../src/physics/return-lab";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import { curvedTrackCover } from "../src/physics/curved-track";
beforeAll(async () => {
  await RAPIER.init();
});
it("checks four proposed compact fork placements against existing physical hardware", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world;
    const crossover = new CrossoverLab(world, { continuousInlets: true });
    const returnTroughs = ([1, 2, 3, 4] as const).map((player) =>
      buildReturnLab(world, player),
    );
    for (const player of [1, 2, 3, 4] as const)
      buildCrossfireExitLab(world, player);
    // Joining the troughs entails an intentional static seam. Moving parts
    // and every other cabinet/crossover collider still require clearance.
    const connectingTroughs = new Set(
      crossover.inletTracks.flat().map((part) => part.collider.handle),
    );
    const existing: RAPIER.Collider[] = [];
    world.forEachCollider((c) => existing.push(c));
    const groups: RAPIER.Collider[][] = [];
    const labs: ForkLab[] = [];
    for (const [x, z, yaw] of [
      [-0.7, -0.35, 0],
      [0.7, -0.35, Math.PI],
      [0.7, 0.35, Math.PI],
      [-0.7, 0.35, 0],
    ] as const) {
      const old = new Set<number>();
      world.forEachCollider((c) => old.add(c.handle));
      labs.push(
        new ForkLab(
          world,
          Math.PI / 60,
          new PlanarFrame({ x, y: 0.26, z }, yaw),
          COMPACT_FORK,
        ),
      );
      const group: RAPIER.Collider[] = [];
      world.forEachCollider((c) => {
        if (!old.has(c.handle)) group.push(c);
      });
      groups.push(group);
    }
    const collisions = () => {
      const result: string[] = [];
      for (let i = 0; i < groups.length; i++)
        for (const own of groups[i]) {
          for (const other of [...existing, ...groups.slice(0, i).flat()]) {
            if (connectingTroughs.has(other.handle) && !own.parent()) continue;
            if (
              (returnTroughs[i].handle === other.handle ||
                curvedTrackCover(returnTroughs[i])?.handle === other.handle) &&
              !own.parent()
            )
              continue;
            // Passing a shape rebuilds it inside the engine, which is slow
            // for the crown trimesh, so pass the small part's shape instead.
            if (
              other.intersectsShape(
                own.shape,
                own.translation(),
                own.rotation(),
              )
            )
              result.push(
                process.env.PACKING_TRACE
                  ? JSON.stringify({
                      i,
                      own: own.translation(),
                      other: other.translation(),
                      ownShape: own.shape.type,
                      otherShape: other.shape.type,
                    })
                  : `${i}:${own.handle}:${other.handle}`,
              );
          }
        }
      return result;
    };
    expect(collisions()).toEqual([]);
    for (const lab of labs)
      for (const gate of [lab.rear, lab.staging, lab.upstream, lab.outlet])
        gate.requestOpen(true);
    for (let i = 0; i < 26 * game.microsteps; i++) {
      for (const lab of labs)
        for (const gate of [lab.rear, lab.staging, lab.upstream, lab.outlet])
          gate.step(world.timestep, []);
      world.step();
      if ((i + 1) % (game.microsteps / 2) === 0)
        expect(collisions()).toEqual([]);
    }
  } finally {
    game.dispose();
  }
}, 90000);
