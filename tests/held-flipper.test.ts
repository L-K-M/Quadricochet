import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { collectFlipperImpulses } from "../src/physics/contacts";
import {
  FLIPPER_IMPULSE_THRESHOLD,
  attributeContacts,
  serve,
} from "../src/core/scoring";
beforeAll(async () => {
  await RAPIER.init();
});
describe("held flipper contact", () => {
  it.each([480, 960])(
    "recognizes a slow rebound at %s Hz without proximity attribution",
    (hz) => {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
      world.timestep = 1 / hz;
      try {
        const flipper = world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased(),
        );
        const collider = world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.04, 0.01, 0.0125),
          flipper,
        );
        const ball = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(0, 0, 0.028)
            .setLinvel(0, 0, -0.05)
            .setCcdEnabled(true),
        );
        const sphere = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.8),
          ball,
        );
        const groups = [
            { player: 1 as const, id: "held", colliders: [collider] },
          ],
          balls = [{ id: "b", collider: sphere }];
        expect(collectFlipperImpulses(world, groups, balls)).toEqual([]);
        let strongest = 0;
        for (let i = 0; i < Math.ceil(hz / 6); i++) {
          world.step();
          for (const event of collectFlipperImpulses(world, groups, balls))
            strongest = Math.max(strongest, event.impulse);
        }
        expect(strongest).toBeGreaterThan(FLIPPER_IMPULSE_THRESHOLD);
        expect(ball.linvel().z).toBeGreaterThan(0);
      } finally {
        world.free();
      }
    },
  );
  it.each([480, 960])("rejects steady resting weight at %s Hz", (hz) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / hz;
    try {
      const flipper = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased(),
      );
      const surface = world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.1, 0.01, 0.1),
        flipper,
      );
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0, 0.024, 0)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0),
        ball,
      );
      let strongest = 0;
      let attribution = serve(1);
      for (let i = 0; i < hz * 2; i++) {
        world.step();
        if (i < hz * 0.5) continue;
        const contacts = collectFlipperImpulses(
          world,
          [{ id: "held", player: 2, colliders: [surface] }],
          [{ id: "ball", collider }],
        );
        for (const contact of contacts)
          strongest = Math.max(strongest, contact.impulse);
        attribution = attributeContacts(attribution, contacts);
      }
      expect(strongest).toBeGreaterThan((0.08 * 9.81) / hz / 2);
      expect(strongest).toBeLessThan(FLIPPER_IMPULSE_THRESHOLD);
      expect(attribution).toEqual(serve(1));
    } finally {
      world.free();
    }
  });
});
