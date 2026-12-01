import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { bakeDrainMesh } from "../src/table/drain-mesh";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { KinematicFlipper } from "../src/physics/kinematic-flipper";
import {
  installCornerBarriers,
  installSumps,
} from "../src/physics/corner-barriers";
beforeAll(async () => {
  await RAPIER.init();
});
describe("lower flipper gap", () => {
  it("allows a centered ball to pass into each drain", () => {
    for (const player of [1, 2, 3, 4] as const) {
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
        installCornerBarriers(world);
        installSumps(world);
        const frame = cornerFrame(player);
        new KinematicFlipper(world, frame, "left");
        new KinematicFlipper(world, frame, "right");
        const p = cornerPoint(frame, 0.13, 0, 0.014);
        const ball = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(p.x, p.y, p.z)
            .setLinvel(
              -frame.inward.x * 0.35,
              -frame.inward.y * 0.35,
              -frame.inward.z * 0.35,
            )
            .setCcdEnabled(true),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
          ball,
        );
        for (let i = 0; i < 480; i++) world.step();
        expect(ball.translation().y).toBeLessThan(-0.04);
      } finally {
        world.free();
      }
    }
  });
});
