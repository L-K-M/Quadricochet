import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";

beforeAll(async () => {
  await RAPIER.init();
});

describe("Rapier bootstrap", () => {
  it("simulates a sphere on a real fixed surface under gravity", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    try {
      world.timestep = 1 / 480;
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(1, 0.05, 1).setTranslation(0, -0.05, 0),
      );
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0, 0.2, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      for (let i = 0; i < 960; i++) world.step();
      expect(body.translation().y).toBeGreaterThan(0.012);
      expect(body.translation().y).toBeLessThan(0.016);
      expect(Math.abs(body.linvel().y)).toBeLessThan(0.05);
    } finally {
      world.free();
    }
  });
});
