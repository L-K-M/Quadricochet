import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { collectFlipperImpulses } from "../src/physics/contacts";
beforeAll(async () => {
  await RAPIER.init();
});
describe("contact normal convention", () => {
  it("orients the reported normal from the first collider to the ball", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const floor = world.createCollider(
        RAPIER.ColliderDesc.cuboid(1, 0.01, 1).setTranslation(0, -0.01, 0),
      );
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.05, 0),
      );
      const sphere = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      let normalY = 0;
      for (let i = 0; i < 120; i++) {
        world.step();
        const events = collectFlipperImpulses(
          world,
          [{ id: "floor", player: 1, colliders: [floor] }],
          [{ id: "ball", collider: sphere }],
        );
        if (events.length) normalY = events[0].normals[0].y;
      }
      expect(normalY).toBeGreaterThan(0.9);
    } finally {
      world.free();
    }
  });
});
