import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  createCrownWorld,
  mechanicalEnergy,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
import { crownHeight } from "../src/table/crown";
beforeAll(async () => {
  await RAPIER.init();
});
describe("passive crown energy", () => {
  it.each([480, 960])(
    "does not add substantial energy during ten seconds at %s Hz",
    (hz) => {
      const lab = createCrownWorld();
      lab.world.timestep = 1 / hz;
      try {
        for (const x of [-1.21, 1.21])
          lab.world.createCollider(
            RAPIER.ColliderDesc.cuboid(0.01, 0.2, 0.675)
              .setTranslation(x, 0.1, 0)
              .setRestitution(0.3),
          );
        for (const z of [-0.685, 0.685])
          lab.world.createCollider(
            RAPIER.ColliderDesc.cuboid(1.2, 0.2, 0.01)
              .setTranslation(0, 0.1, z)
              .setRestitution(0.3),
          );
        const ball = spawnSteelBall(lab.world, {
          x: 0.05,
          y: crownHeight(0.05, 0.02) + 0.0135,
          z: 0.02,
        });
        let previous = mechanicalEnergy(ball.body);
        const initial = previous;
        let positive = 0;
        for (let i = 0; i < 10 * hz; i++) {
          lab.world.step();
          const energy = mechanicalEnergy(ball.body);
          positive += Math.max(0, energy - previous);
          previous = energy;
        }
        expect(positive).toBeLessThan(Math.max(0.01, initial) * 0.01);
      } finally {
        lab.dispose();
      }
    },
  );
});
