import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { SpringPlunger } from "../src/physics/plunger";
beforeAll(async () => {
  await RAPIER.init();
});
describe("launcher calibration lane", () => {
  it.each([0.65, 1])(
    "clears a guarded uphill lane at compression %s",
    (compression) => {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        const angle = (8 * Math.PI) / 180,
          rotation = new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 0, 1),
            angle,
          );
        const axis = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0),
          normal = new THREE.Vector3(-Math.sin(angle), Math.cos(angle), 0);
        const point = (x: number, y: number, z = 0) =>
          axis
            .clone()
            .multiplyScalar(x)
            .addScaledVector(normal, y)
            .add(new THREE.Vector3(0, 0, z));
        const floor = point(0.25, -0.01);
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.3, 0.01, 0.035)
            .setTranslation(floor.x, floor.y, floor.z)
            .setRotation(rotation)
            .setFriction(0.1),
        );
        for (const z of [-0.04, 0.04]) {
          const p = point(0.25, 0.02, z);
          world.createCollider(
            RAPIER.ColliderDesc.cuboid(0.3, 0.03, 0.005)
              .setTranslation(p.x, p.y, p.z)
              .setRotation(rotation),
          );
        }
        const rest = point(0, 0.014);
        const plunger = new SpringPlunger(world, rest, axis, rotation);
        plunger.charge(compression);
        world.step();
        const p = point(-0.0065, 0.014);
        const ball = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(p.x, p.y, p.z)
            .setCcdEnabled(true),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
          ball,
        );
        plunger.release();
        let cleared = false;
        let speed = 0;
        for (let i = 0; i < 960; i++) {
          plunger.step();
          world.step();
          const q = ball.translation();
          if (q.x * axis.x + q.y * axis.y >= 0.35) {
            const v = ball.linvel();
            speed = v.x * axis.x + v.y * axis.y;
            cleared = true;
            break;
          }
        }
        expect(cleared).toBe(true);
        expect(speed).toBeGreaterThan(0.1);
      } finally {
        world.free();
      }
    },
  );
});
