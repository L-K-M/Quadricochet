import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildRampApproach } from "../src/physics/ramp-approach";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([1, 2, 3, 4] as const)(
  "keeps player %s's unjoined ramp clear of the junction",
  (player) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    try {
      new CrossoverLab(world, { continuousInlets: true });
      const junction: RAPIER.Collider[] = [];
      world.forEachCollider((collider) => junction.push(collider));
      const ramp = buildRampApproach(world, player).collider;
      const collisions = junction.filter((other) =>
        ramp.intersectsShape(
          other.shape,
          other.translation(),
          other.rotation(),
        ),
      );
      expect(collisions.map((collider) => collider.handle)).toEqual([]);
    } finally {
      world.free();
    }
  },
);
