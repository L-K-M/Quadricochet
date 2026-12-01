import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { collectFlipperImpulses } from "../src/physics/contacts";
import { KinematicFlipper } from "../src/physics/kinematic-flipper";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { bakeDrainMesh } from "../src/table/drain-mesh";
beforeAll(async () => {
  await RAPIER.init();
});
describe("pair-specific flipper attribution", () => {
  it("does not attribute an unrelated floor contact to either flipper", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const mesh = bakeDrainMesh();
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(
          mesh.positions,
          mesh.indices,
        ).setCollisionGroups(0x00040001),
      );
      const frame = cornerFrame(1),
        left = new KinematicFlipper(world, frame, "left"),
        right = new KinematicFlipper(world, frame, "right");
      const p = cornerPoint(frame, 0.25, 0, 0.05);
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setCcdEnabled(true),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      const groups = [
        { player: 1 as const, id: "left", colliders: left.colliders },
        { player: 1 as const, id: "right", colliders: right.colliders },
      ];
      for (let i = 0; i < 120; i++) {
        world.step();
        expect(
          collectFlipperImpulses(world, groups, [{ id: "ball", collider }]),
        ).toEqual([]);
      }
      expect(ball.translation().y).toBeLessThan(p.y - 0.01);
    } finally {
      world.free();
    }
  });
});
