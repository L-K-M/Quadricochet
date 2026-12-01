import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { KinematicFlipper } from "../src/physics/kinematic-flipper";
import { cornerFrame } from "../src/table/corners";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([1, 2, 3, 4] as const)(
  "physically strikes two moving balls with player %s's simultaneous flippers",
  (player) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 960;
    try {
      const flippers = (["left", "right"] as const).map(
        (side) =>
          new KinematicFlipper(world, cornerFrame(player), side, false, 4),
      );
      const balls = flippers.map((flipper) => {
        const center = new THREE.Vector3().copy(flipper.body.translation()),
          rotation = new THREE.Quaternion().copy(flipper.body.rotation()),
          position = new THREE.Vector3(0, 0, 0.045)
            .applyQuaternion(rotation)
            .add(center),
          velocity = new THREE.Vector3(0, 0, -6).applyQuaternion(rotation),
          body = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(position.x, position.y, position.z)
              .setLinvel(velocity.x, velocity.y, velocity.z)
              .setCcdEnabled(true),
          ),
          collider = world.createCollider(
            RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.2),
            body,
          );
        return { body, collider };
      });
      const hit = [false, false],
        crossed = [false, false];
      for (const flipper of flippers) flipper.setPressed(true);
      for (let step = 0; step < 120; step++) {
        for (const flipper of flippers) flipper.advance();
        world.step();
        for (let i = 0; i < flippers.length; i++) {
          const flipper = flippers[i],
            ball = balls[i];
          for (const collider of flipper.colliders)
            world.contactPair(collider, ball.collider, (manifold) => {
              for (let c = 0; c < manifold.numContacts(); c++)
                if (manifold.contactImpulse(c) > 1e-5) hit[i] = true;
            });
          const local = new THREE.Vector3()
            .copy(ball.body.translation())
            .sub(new THREE.Vector3().copy(flipper.body.translation()))
            .applyQuaternion(
              new THREE.Quaternion().copy(flipper.body.rotation()).invert(),
            );
          if (
            Math.abs(local.x) < 0.0325 &&
            Math.abs(local.y) < 0.01 &&
            local.z < -0.026
          )
            crossed[i] = true;
        }
      }
      expect(hit).toEqual([true, true]);
      expect(crossed).toEqual([false, false]);
    } finally {
      world.free();
    }
  },
);
