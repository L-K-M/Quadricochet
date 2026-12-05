import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { collectFlipperImpulses } from "../src/physics/contacts";
import { RAISE_TIME_S } from "../src/physics/flipper";
import { KinematicFlipper } from "../src/physics/kinematic-flipper";
import { cornerFrame, cornerPoint } from "../src/table/corners";
beforeAll(async () => {
  await RAPIER.init();
});
describe("sloped corner flipper", () => {
  it("sweeps a real ball on the corner tangent", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const frame = cornerFrame(1);
      const flipper = new KinematicFlipper(world, frame, "left");
      const pivot = cornerPoint(frame, 0.11, -0.1086, 0.014);
      const normal = new THREE.Vector3(
        frame.normal.x,
        frame.normal.y,
        frame.normal.z,
      );
      const axis = new THREE.Vector3(
        frame.inward.x,
        frame.inward.y,
        frame.inward.z,
      )
        .multiplyScalar(-0.5)
        .add(
          new THREE.Vector3(
            frame.right.x,
            frame.right.y,
            frame.right.z,
          ).multiplyScalar(Math.sqrt(3) / 2),
        )
        .applyAxisAngle(normal, 0.5);
      const point = new THREE.Vector3(
        pivot.x,
        pivot.y,
        pivot.z,
      ).addScaledVector(axis, 0.065);
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(point.x, point.y, point.z)
          .setCcdEnabled(true),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      let peak = 0;
      flipper.setPressed(true);
      for (let i = 0; i < Math.ceil(RAISE_TIME_S * 480); i++) {
        flipper.advance();
        world.step();
        for (const event of collectFlipperImpulses(
          world,
          [{ player: 1, id: "f", colliders: flipper.colliders }],
          [{ id: "b", collider }],
        ))
          peak = Math.max(peak, event.impulse);
      }
      expect(peak).toBeGreaterThan(0.001);
      const velocity = ball.linvel();
      expect(Math.hypot(velocity.x, velocity.y, velocity.z)).toBeGreaterThan(
        0.1,
      );
    } finally {
      world.free();
    }
  });
});
