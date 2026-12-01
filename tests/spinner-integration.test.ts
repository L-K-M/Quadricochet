import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { SpinnerRotor } from "../src/physics/spinner-rotor";
import { EventReducer, type GameEvent } from "../src/core/reducer";
import { ScoreLedger, serve } from "../src/core/scoring";
beforeAll(async () => {
  await RAPIER.init();
});
describe("spinner attribution integration", () => {
  it.each([480, 960])(
    "latches a physical contact and awards a coasting turn at %s Hz",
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
            .setLinvel(-normal.x * 4, -normal.y * 4, -normal.z * 4)
            .setCcdEnabled(true),
        );
        const collider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
          ball,
        );
        const ledger = new ScoreLedger(),
          reducer = new EventReducer(ledger, {
            rotor: (_feature, id, impulse, attribution) =>
              rotor.logic.contact([
                { ballId: id, impulse, controller: attribution.controller },
              ]),
            rotorStep: () => rotor.sample(),
          });
        reducer.addBall("b", serve(1));
        const perTick = hz / 240;
        for (let micro = 0; micro < 5 * hz; micro++) {
          world.step();
          const tick = Math.floor(micro / perTick),
            step = micro % perTick,
            events: GameEvent[] = [];
          for (const contact of rotor.contacts(world, [{ id: "b", collider }]))
            events.push({
              kind: "rotor-contact",
              priority: "score",
              tick,
              microstep: step,
              hitFraction: 1000000,
              featureId: "spinner",
              ballId: contact.ballId,
              sequence: 0,
              impulse: contact.impulse,
            });
          events.push({
            kind: "rotor-step",
            priority: "score",
            tick,
            microstep: step,
            hitFraction: 1000000,
            featureId: "spinner",
            ballId: "\uffff",
            sequence: 0,
          });
          reducer.reduce(events);
        }
        expect(ledger.score(1)).toBeGreaterThanOrEqual(100);
      } finally {
        world.free();
      }
    },
  );
});
