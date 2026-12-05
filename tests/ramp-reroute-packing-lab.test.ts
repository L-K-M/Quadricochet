import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildRampApproach } from "../src/physics/ramp-approach";
import { COMPACT_FORK, ForkLab } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";

beforeAll(async () => {
  await RAPIER.init();
});

it("keeps the four candidate approaches mutually clear of each other and installed hardware", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world;
    new CrossoverLab(world, { continuousInlets: true });
    const previous: RAPIER.Collider[] = [];
    world.forEachCollider((collider) => previous.push(collider));
    for (const player of [1, 2, 3, 4] as const) {
      const ramp = buildRampApproach(world, player, {
        startX: -0.462,
        startZ: -0.272,
        endX: -0.08,
        endZ: -0.54,
        endHeight: 0.215,
      }).collider;
      const conflicts = previous.filter(
        (collider) =>
          collider.handle !== game.crownCollider.handle &&
          collider.handle !== game.spinners[player - 1].collider.handle &&
          ramp.intersectsShape(
            collider.shape,
            collider.translation(),
            collider.rotation(),
          ),
      );
      expect(
        conflicts.map((collider) => ({
          handle: collider.handle,
          at: collider.translation(),
        })),
      ).toEqual([]);
      previous.push(ramp);
    }
  } finally {
    game.dispose();
  }
});

it("samples reversed fork stops against all four candidate ramps and the junction", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world;
    new CrossoverLab(world, { continuousInlets: true });
    for (const player of [1, 2, 3, 4] as const)
      buildRampApproach(world, player, {
        startX: -0.462,
        startZ: -0.272,
        endX: -0.08,
        endZ: -0.54,
        endHeight: 0.215,
      });
    const prior: RAPIER.Collider[] = [];
    world.forEachCollider((collider) => prior.push(collider));
    const groups: RAPIER.Collider[][] = [];
    const forks: ForkLab[] = [];
    for (const [x, z, yaw] of [
      [-0.7, -0.5, Math.PI],
      [0.7, -0.5, 0],
      [0.7, 0.5, 0],
      [-0.7, 0.5, Math.PI],
    ] as const) {
      const known = new Set<number>();
      world.forEachCollider((c) => known.add(c.handle));
      forks.push(
        new ForkLab(
          world,
          Math.PI / 60,
          new PlanarFrame({ x, y: 0.25, z }, yaw),
          COMPACT_FORK,
        ),
      );
      const group: RAPIER.Collider[] = [];
      world.forEachCollider((c) => {
        if (!known.has(c.handle)) group.push(c);
      });
      groups.push(group);
    }
    const overlaps = () => {
      const collisions: string[] = [];
      for (let i = 0; i < groups.length; i++)
        for (const moving of groups[i])
          for (const other of [...prior, ...groups.slice(0, i).flat()])
            // Passing a shape rebuilds it inside the engine, which is slow
            // for the crown trimesh, so pass the small moving part's shape.
            if (
              other.intersectsShape(
                moving.shape,
                moving.translation(),
                moving.rotation(),
              )
            )
              collisions.push(`${i}:${moving.handle}:${other.handle}`);
      return collisions;
    };
    expect(overlaps()).toEqual([]);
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
      if ((step + 1) % (game.microsteps / 2) === 0)
        expect(overlaps()).toEqual([]);
    }
  } finally {
    game.dispose();
  }
}, 60000);
