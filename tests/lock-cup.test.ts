import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { LockCup } from "../src/physics/lock-cup";

beforeAll(async () => {
  await RAPIER.init();
});

describe("laboratory lock cup", () => {
  it("holds a real ball, waits for an obstructed exit, then ejects once through its gate", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const cup = new LockCup(world, { x: 0, y: 0, z: 0 });
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.275, 0.005, 0.5).setTranslation(
          0.4,
          -0.005,
          0,
        ),
      );
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0, 0.014, 0)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      const obstacle = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0.13, 0.014, 0)
          .setCanSleep(false),
      );
      const obstacleCollider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        obstacle,
      );
      const balls = [
        { id: "locked", body, collider },
        { id: "obstacle", body: obstacle, collider: obstacleCollider },
      ];
      for (let i = 0; i < 120; i++) {
        cup.step(Math.floor(i / 2), world.timestep, balls);
        world.step();
      }
      expect(Math.abs(body.translation().x)).toBeLessThan(0.01);
      cup.requestEjection("locked");
      for (let i = 120; i < 360; i++) {
        expect(cup.step(Math.floor(i / 2), world.timestep, balls)).toBe(false);
        world.step();
      }
      expect(Math.abs(body.translation().x)).toBeLessThan(0.01);
      expect(cup.gate.openness).toBeCloseTo(0);
      obstacle.setTranslation({ x: 0.3, y: 0.014, z: 0.2 }, true);
      let fires = 0;
      for (let i = 360; i < 600; i++) {
        if (cup.step(Math.floor(i / 2), world.timestep, balls)) fires++;
        world.step();
      }
      expect(fires).toBe(1);
      expect(body.translation().x).toBeGreaterThan(0.1);
      expect(cup.busy).toBe(false);
      expect(cup.gate.openness).toBeCloseTo(0);
    } finally {
      world.free();
    }
  });
  it("ejects a ball resting against the forward edge and remains busy until the gate closes", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const cup = new LockCup(world, { x: 0, y: 0, z: 0 });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0.0265, 0.0135, 0)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      const balls = [{ id: "locked", body, collider }];
      for (let i = 0; i < 100; i++) {
        cup.step(Math.floor(i / 2), world.timestep, balls);
        world.step();
      }
      cup.requestEjection("locked");
      let fired = 0,
        closingChecked = false;
      for (let i = 100; i < 600; i++) {
        if (cup.step(Math.floor(i / 2), world.timestep, balls)) fired++;
        world.step();
        if (
          fired &&
          body.translation().x > 0.14 &&
          cup.gate.openness > 0.01 &&
          !closingChecked
        ) {
          expect(cup.busy).toBe(true);
          expect(() => cup.requestEjection("other")).toThrow();
          closingChecked = true;
        }
      }
      expect(fired).toBe(1);
      expect(closingChecked).toBe(true);
      expect(cup.busy).toBe(false);
    } finally {
      world.free();
    }
  });
  it("requests search and recovery once when an occupied exit cannot make progress", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const cup = new LockCup(world, { x: 0, y: 0, z: 0 });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0, 0.0135, 0)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      const obstacle = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
          0.13,
          0.0135,
          0,
        ),
      );
      const obstacleCollider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135),
        obstacle,
      );
      const balls = [
        { id: "held", body, collider },
        { id: "other", body: obstacle, collider: obstacleCollider },
      ];
      for (let i = 0; i < 20; i++) {
        cup.step(0, world.timestep, balls);
        world.step();
      }
      cup.requestEjection("held");
      for (let i = 0; i <= 7200; i++) {
        cup.step(Math.floor(i / 2), world.timestep, balls);
        world.step();
      }
      expect(cup.recoveryRequested).toBe(true);
      expect(
        cup.watchdogLog.filter((event) => event.kind === "search"),
      ).toHaveLength(1);
      expect(
        cup.watchdogLog.filter((event) => event.kind === "recovery"),
      ).toHaveLength(1);
      expect(cup.gate.openness).toBeCloseTo(0);
      cup.step(3601, world.timestep, balls);
      expect(
        cup.watchdogLog.filter((event) => event.kind === "recovery"),
      ).toHaveLength(1);
    } finally {
      world.free();
    }
  });
});
