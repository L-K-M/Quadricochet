import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
beforeAll(async () => {
  await RAPIER.init();
});
describe("collision laboratory", () => {
  it("exchanges momentum between two opposing moving balls at 960 Hz", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 960;
    try {
      const first = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.09, 0, 0)
          .setLinvel(6, 0, 0)
          .setCcdEnabled(true),
      );
      const second = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0.09, 0, 0)
          .setLinvel(-4, 0, 0)
          .setCcdEnabled(true),
      );
      for (const body of [first, second])
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.8),
          body,
        );
      for (let i = 0; i < 60; i++) world.step();
      expect(first.linvel().x).toBeLessThan(0);
      expect(second.linvel().x).toBeGreaterThan(0);
      expect(first.translation().x).toBeLessThan(second.translation().x);
    } finally {
      world.free();
    }
  });
  it("transfers momentum between two dynamic CCD balls", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const first = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.08, 0, 0)
          .setLinvel(1, 0, 0)
          .setCcdEnabled(true),
      );
      const second = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0, 0, 0)
          .setCcdEnabled(true),
      );
      for (const ball of [first, second])
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.8),
          ball,
        );
      for (let n = 0; n < 80; n++) world.step();
      expect(second.linvel().x).toBeGreaterThan(0.5);
      expect(first.linvel().x).toBeLessThan(second.linvel().x);
    } finally {
      world.free();
    }
  });
  it("rebounds from a fixed rail without a scripted impulse", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.01, 0.1, 0.1).setRestitution(0.5),
      );
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.1, 0, 0)
          .setLinvel(1, 0, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.5),
        ball,
      );
      for (let n = 0; n < 80; n++) world.step();
      expect(ball.linvel().x).toBeLessThan(-0.2);
      expect(Math.abs(ball.linvel().x)).toBeLessThanOrEqual(1.01);
    } finally {
      world.free();
    }
  });
});
