import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { curvedTrackCover } from "../src/physics/curved-track";
import { buildForkIngressLab } from "../src/physics/fork-ingress-lab";
import { COMPACT_FORK, ForkLab } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";

beforeAll(async () => {
  await RAPIER.init();
});

it("keeps fork moving stops clear of the proposed ingress troughs", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world;
    new CrossoverLab(world, { continuousInlets: true });
    const tracks = ([1, 2, 3, 4] as const).map((player) =>
      buildForkIngressLab(world, player),
    );
    const trackParts = tracks.flatMap((track) => {
      const cover = curvedTrackCover(track);
      return cover ? [track, cover] : [track];
    });
    const forks: ForkLab[] = [];
    for (const [x, z, yaw] of [
      [-0.7, -0.5, Math.PI],
      [0.7, -0.5, 0],
      [0.7, 0.5, 0],
      [-0.7, 0.5, Math.PI],
    ] as const)
      forks.push(
        new ForkLab(
          world,
          Math.PI / 60,
          new PlanarFrame({ x, y: 0.25, z }, yaw),
          COMPACT_FORK,
        ),
      );
    for (const fork of forks)
      for (const gate of [fork.rear, fork.staging, fork.upstream, fork.outlet])
        gate.requestOpen(true);
    for (let step = 0; step < 26 * game.microsteps; step++) {
      for (const fork of forks)
        for (const gate of [
          fork.rear,
          fork.staging,
          fork.upstream,
          fork.outlet,
        ])
          gate.step(world.timestep, []);
      world.step();
      for (const fork of forks)
        for (const gate of [
          fork.rear,
          fork.staging,
          fork.upstream,
          fork.outlet,
        ])
          for (const track of trackParts)
            expect(
              gate.collider.intersectsShape(
                track.shape,
                track.translation(),
                track.rotation(),
              ),
            ).toBe(false);
    }
  } finally {
    game.dispose();
  }
}, 30000);
