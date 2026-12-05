import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { FlipperMotion, RAISE_TIME_S } from "../src/physics/flipper";

beforeAll(async () => {
  await RAPIER.init();
});

describe("kinematic flipper contact laboratory", () => {
  it.each([2, 4])(
    "transfers momentum through a moving collider at %s microsteps",
    (microsteps) => {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
      world.timestep = 1 / (240 * microsteps);
      try {
        const bat = world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
            0.04,
            0,
            0,
          ),
        );
        const batCollider = world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.04, 0.01, 0.008),
          bat,
        );
        const ball = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(0.065, 0, -0.022)
            .setCcdEnabled(true),
        );
        const ballCollider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
          ball,
        );
        const motion = new FlipperMotion(microsteps);
        motion.setPressed(true);
        let maxImpulse = 0;
        for (let i = 0; i < Math.ceil(RAISE_TIME_S * 240) * microsteps; i++) {
          const angle = motion.step();
          bat.setNextKinematicTranslation({
            x: 0.04 * Math.cos(angle),
            y: 0,
            z: -0.04 * Math.sin(angle),
          });
          bat.setNextKinematicRotation({
            x: 0,
            y: Math.sin(angle / 2),
            z: 0,
            w: Math.cos(angle / 2),
          });
          world.step();
          world.contactPair(batCollider, ballCollider, (manifold) => {
            for (let contact = 0; contact < manifold.numContacts(); contact++) {
              maxImpulse = Math.max(
                maxImpulse,
                manifold.contactImpulse(contact),
              );
            }
          });
        }
        expect(maxImpulse).toBeGreaterThan(0.001);
        expect(ball.linvel().z).toBeLessThan(-0.05);
      } finally {
        world.free();
      }
    },
  );
});
