import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { DropBank } from "../src/physics/drop-bank";
beforeAll(async () => {
  await RAPIER.init();
});
describe("physical drop bank", () => {
  it.each([480, 960])("preserves the 100 ms drop duration at %s Hz", (hz) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / hz;
    try {
      const bank = new DropBank(world, 1);
      bank.knock(bank.targets[0].id, 0);
      for (let i = 0; i < hz * 0.05; i++) {
        bank.step(0, []);
        world.step();
      }
      expect(bank.targets[0].progress).toBeCloseTo(0.5, 5);
      for (let i = 0; i < hz * 0.05; i++) {
        bank.step(0, []);
        world.step();
      }
      expect(bank.state.state(0)).toBe("down");
    } finally {
      world.free();
    }
  });
  it("knocks three moving targets and only resets when clear", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const bank = new DropBank(world, 1);
      let tick = 0;
      for (let index = 0; index < 3; index++) {
        const target = bank.targets[index],
          p = target.body.translation(),
          q = target.body.rotation(),
          face = new THREE.Vector3(0, 0, 1).applyQuaternion(
            new THREE.Quaternion(q.x, q.y, q.z, q.w),
          );
        const ball = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(
              p.x + face.x * 0.035,
              p.y + face.y * 0.035,
              p.z + face.z * 0.035,
            )
            .setLinvel(-face.x, -face.y, -face.z)
            .setCcdEnabled(true),
        );
        const collider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
          ball,
        );
        let accepted = false;
        for (let step = 0; step < 100 && !accepted; step++) {
          bank.step(tick, []);
          world.step();
          for (const event of bank.contacts(world, [
            { id: "ball", collider },
          ])) {
            const result = bank.knock(event.featureId, tick);
            accepted = result.accepted;
            expect(result.bank).toBe(index === 2);
          }
          tick++;
        }
        expect(accepted).toBe(true);
        world.removeRigidBody(ball);
        for (let i = 0; i < 50; i++) {
          bank.step(tick, []);
          world.step();
          tick++;
        }
      }
      expect(bank.state.state(0)).toBe("down");
      const blocker = bank.targets[0].origin;
      for (let i = 0; i < 400; i++) {
        bank.step(tick, [blocker]);
        world.step();
        tick++;
      }
      expect(bank.state.state(0)).toBe("down");
      for (let i = 0; i < 60; i++) {
        bank.step(tick, []);
        world.step();
        tick++;
      }
      expect(bank.state.state(0)).toBe("up");
    } finally {
      world.free();
    }
  });
});
