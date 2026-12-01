import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { collectFlipperImpulses } from "../src/physics/contacts";
beforeAll(async () => {
  await RAPIER.init();
});
describe("opposing contact attribution", () => {
  it.each([480, 960])(
    "keeps opposing flipper contacts distinct at %s Hz",
    (hz) => {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
      world.timestep = 1 / hz;
      try {
        const left = world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
            -0.03,
            0,
            0,
          ),
        );
        const l = world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.004, 0.02, 0.02),
          left,
        );
        const right = world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
            0.03,
            0,
            0,
          ),
        );
        const r = world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.004, 0.02, 0.02),
          right,
        );
        const ball = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true),
        );
        const c = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
          ball,
        );
        const seen = new Set<string>();
        let simultaneous = false;
        for (let i = 1; i <= (10 * hz) / 480; i++) {
          const travel = (i * 0.0013 * 480) / hz;
          left.setNextKinematicTranslation({ x: -0.03 + travel, y: 0, z: 0 });
          right.setNextKinematicTranslation({ x: 0.03 - travel, y: 0, z: 0 });
          world.step();
          const events = collectFlipperImpulses(
            world,
            [
              { player: 1, id: "l", colliders: [l] },
              { player: 2, id: "r", colliders: [r] },
            ],
            [{ id: "b", collider: c }],
          );
          if (events.length === 2) {
            simultaneous = true;
            for (const event of events)
              for (const normal of event.normals) {
                expect(Math.abs(normal.x)).toBeGreaterThan(0.9);
                expect(Math.abs(normal.y)).toBeLessThan(0.01);
              }
          }
          for (const event of events) seen.add(event.flipperId);
        }
        expect(simultaneous).toBe(true);
        expect(seen).toEqual(new Set(["l", "r"]));
      } finally {
        world.free();
      }
    },
  );
});
