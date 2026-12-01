import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildCurvedTrack } from "../src/physics/curved-track";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  [0.065, 0.1].flatMap((coverHeight) =>
    [0.5, 3, 6, 12].flatMap((speed) =>
      [
        { x: 0, z: 0 },
        { x: 0.001, z: 0.01 },
        { x: 0.075, z: -0.01 },
      ].map(({ x, z }) => ({ coverHeight, speed, x, z })),
    ),
  ),
)(
  "contains an upward $speed m/s shot at ($x, $z) beneath a $coverHeight m cover",
  ({ coverHeight, speed, x, z }) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      buildCurvedTrack(
        world,
        [
          { x: -0.1, y: 0, z: 0 },
          { x: 0, y: 0, z: 0 },
          { x: 0.1, y: 0, z: 0 },
        ],
        0.05,
        0.1,
        1,
        0.05,
        1,
        1,
        undefined,
        coverHeight,
      );
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(x, 0.025, z)
          .setLinvel(0, speed, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      let maxY = -Infinity;
      for (let i = 0; i < 120; i++) {
        world.step();
        maxY = Math.max(maxY, body.translation().y);
      }
      expect(maxY).toBeGreaterThan(coverHeight - 0.018);
      expect(maxY).toBeLessThan(coverHeight - 0.003);
    } finally {
      world.free();
    }
  },
);
