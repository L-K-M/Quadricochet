import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildTrack } from "../src/physics/track";
beforeAll(async () => {
  await RAPIER.init();
});
describe("physical track crossing", () => {
  it("allows a lower ball under a track while an upper ball remains supported", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(1, 0.01, 1).setTranslation(0, -0.01, 0),
      );
      buildTrack(world, [
        { x: -0.5, y: 0.08, z: 0 },
        { x: 0.5, y: 0.08, z: 0 },
      ]);
      const lower = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0, 0.014, -0.2)
          .setLinvel(0, 0, 0.5)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        lower,
      );
      const upper = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.3, 0.095, 0)
          .setLinvel(0.3, 0, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        upper,
      );
      for (let i = 0; i < 480; i++) world.step();
      expect(lower.translation().z).toBeGreaterThan(0.1);
      expect(upper.translation().y).toBeGreaterThan(0.085);
    } finally {
      world.free();
    }
  });
});
