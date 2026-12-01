import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { SpinnerRotor } from "../src/physics/spinner-rotor";
import { cornerFrame } from "../src/table/corners";
beforeAll(async () => {
  await RAPIER.init();
});
describe("physical spinner", () => {
  it.each([480, 960])(
    "rotates through an off-center impact and coasts at %s Hz",
    (hz) => {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
      world.timestep = 1 / hz;
      try {
        const rotor = new SpinnerRotor(world, 1),
          p = rotor.body.translation(),
          q = rotor.body.rotation(),
          rotation = new THREE.Quaternion(q.x, q.y, q.z, q.w),
          normal = new THREE.Vector3(0, 0, 1).applyQuaternion(rotation),
          up = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation),
          position = new THREE.Vector3(p.x, p.y, p.z)
            .addScaledVector(normal, 0.035)
            .addScaledVector(up, 0.012);
        const ball = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(position.x, position.y, position.z)
            .setLinvel(-normal.x, -normal.y, -normal.z)
            .setCcdEnabled(true),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
          ball,
        );
        let peak = 0;
        for (let i = 0; i < hz / 2; i++) {
          world.step();
          rotor.sample();
          const w = rotor.body.angvel();
          peak = Math.max(peak, Math.hypot(w.x, w.y, w.z));
        }
        expect(peak).toBeGreaterThan(0.5);
        const w = rotor.body.angvel();
        expect(Math.hypot(w.x, w.y, w.z)).toBeGreaterThan(0.1);
      } finally {
        world.free();
      }
    },
  );
  it.each([480, 960])(
    "keeps extreme motion below half a turn per microstep at %s Hz",
    (hz) => {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
      world.timestep = 1 / hz;
      try {
        const rotor = new SpinnerRotor(world, 1),
          axis = cornerFrame(1).right;
        rotor.body.setAngvel(
          { x: axis.x * 10000, y: axis.y * 10000, z: axis.z * 10000 },
          true,
        );
        world.step();
        const w = rotor.body.angvel();
        expect(Math.hypot(w.x, w.y, w.z) * world.timestep).toBeLessThan(
          Math.PI,
        );
        expect(() => rotor.sample()).not.toThrow();
      } finally {
        world.free();
      }
    },
  );
});
