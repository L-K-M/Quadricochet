import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { RAISE_TIME_S } from "../src/physics/flipper";
import { KinematicFlipper } from "../src/physics/kinematic-flipper";
import { cornerFrame } from "../src/table/corners";
beforeAll(async () => {
  await RAPIER.init();
});
describe("mirrored flipper fixture", () => {
  it("pushes balls along the swept tangent in all four corners and both sides", () => {
    const speeds: number[] = [];
    for (const player of [1, 2, 3, 4] as const)
      for (const side of ["left", "right"] as const) {
        const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
        world.timestep = 1 / 480;
        try {
          const flipper = new KinematicFlipper(
            world,
            cornerFrame(player),
            side,
          );
          const q = flipper.body.rotation();
          const rotation = new THREE.Quaternion(q.x, q.y, q.z, q.w);
          const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation),
            normal = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation);
          const p = flipper.body.translation();
          const pivot = new THREE.Vector3(p.x, p.y, p.z).addScaledVector(
            axis,
            -0.0425,
          );
          const mid = axis
            .clone()
            .applyAxisAngle(normal, side === "left" ? 0.5 : -0.5);
          const point = pivot.addScaledVector(mid, 0.065);
          const ball = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(point.x, point.y, point.z)
              .setCcdEnabled(true),
          );
          world.createCollider(
            RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
            ball,
          );
          flipper.setPressed(true);
          for (let i = 0; i < Math.ceil(RAISE_TIME_S * 480); i++) {
            flipper.advance();
            world.step();
          }
          const v = ball.linvel();
          const velocity = new THREE.Vector3(v.x, v.y, v.z);
          const direction = new THREE.Vector3()
            .crossVectors(normal, mid)
            .multiplyScalar(side === "left" ? 1 : -1);
          expect(velocity.dot(direction)).toBeGreaterThan(0.1);
          expect(Math.abs(velocity.dot(normal))).toBeLessThan(0.05);
          speeds.push(velocity.length());
        } finally {
          world.free();
        }
      }
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeLessThan(0.01);
  });
});
