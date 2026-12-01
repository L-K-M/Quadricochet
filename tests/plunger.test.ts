import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { SpringPlunger } from "../src/physics/plunger";
beforeAll(async () => {
  await RAPIER.init();
});
describe("spring plunger fixture", () => {
  it("launches a ball through physical contact", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const plunger = new SpringPlunger(
        world,
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
      );
      plunger.charge(0.65);
      world.step();
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.0065, 0, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      plunger.release();
      for (let i = 0; i < 100; i++) {
        plunger.step();
        world.step();
      }
      expect(ball.linvel().x).toBeGreaterThan(0.2);
    } finally {
      world.free();
    }
  });
});
