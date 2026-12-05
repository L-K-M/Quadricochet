import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { SpinnerRotor } from "../src/physics/spinner-rotor";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";
import { GameSimulation } from "../src/simulation/game";
import { TICKS_PER_SECOND } from "../src/core/clock";
import type { PlayerId } from "../src/core/scoring";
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
  it.each([1, 2, 3, 4] as PlayerId[])(
    "lets a slow ball roll under player %s's installed rotor",
    (player) => {
      // A ball released just uphill of the rotor rolls down toward the
      // corner, through the blade, at walking pace. Across the blade's
      // width it must pass under the axle rather than wedge beneath it.
      const frame = cornerFrame(player),
        side = player === 1 || player === 3 ? -1 : 1,
        along = (p: { x: number; z: number }) =>
          (p.x - frame.origin.x) * frame.inward.x +
          (p.z - frame.origin.z) * frame.inward.z;
      const stuck: string[] = [];
      for (const offset of [-0.015, 0, 0.015]) {
        const game = new GameSimulation(null, 4, 144);
        try {
          game.start();
          while (game.rules.inventory.get("base-1").state !== "live")
            game.step();
          const ball = game
            .getBallBodies()
            .find((b) => b.id === "base-1")!.body;
          const p = cornerPoint(frame, 0.56, side * 0.17 + offset);
          ball.setTranslation(
            { x: p.x, y: crownHeight(p.x, p.z) + 0.0136, z: p.z },
            true,
          );
          ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
          ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
          let passed = false;
          for (let t = 0; t < 4 * TICKS_PER_SECOND && !passed; t++) {
            game.step();
            const body = game
              .getBallBodies()
              .find((b) => b.id === "base-1")?.body;
            passed =
              game.rules.inventory.get("base-1").state !== "live" ||
              !body ||
              along(body.translation()) < 0.46;
          }
          if (!passed) stuck.push(`offset ${offset}`);
        } finally {
          game.dispose();
        }
      }
      expect(stuck).toEqual([]);
    },
    120_000,
  );
});
