import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { PocketPusher } from "../src/physics/pocket-pusher";

beforeAll(async () => {
  await RAPIER.init();
});

describe("staged physical pocket pusher", () => {
  it("sets and clears a bounded staging setback without moving the body or driven endpoint", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const pusher = new PocketPusher(
        world,
        { x: 0, y: 0.02, z: 0 },
        { x: 1, z: 0 },
        1,
        { parkAbove: true },
      );
      const before = pusher.replayState();
      pusher.prepareStaging({ x: -0.005, y: 0.02, z: 0 }, true);
      const adjusted = pusher.replayState();
      expect(adjusted.stagingSetback).toBeCloseTo(0.0045, 6);
      expect(adjusted.staged.x).toBeCloseTo(-0.0345, 6);
      expect(adjusted.driven).toEqual(before.driven);
      expect(adjusted.body).toEqual(before.body);
      pusher.stage();
      expect(() =>
        pusher.prepareStaging({ x: 0, y: 0.02, z: 0 }, true),
      ).toThrow("Pusher is busy");
      for (let i = 0; i < 200 && pusher.phase !== "staged"; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      expect(pusher.phase).toBe("staged");
      pusher.cancelBeforeDrive();
      for (let i = 0; i < 200 && pusher.phase !== "parked"; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      expect(pusher.phase).toBe("parked");
      const parked = pusher.body.translation();
      pusher.prepareStaging({ x: 0, y: 0.02, z: 0 }, false);
      expect(pusher.replayState().staged).toEqual(before.staged);
      expect(pusher.body.translation()).toEqual(parked);
    } finally {
      world.free();
    }
  });

  it("aligns within its bounded pocket without teleporting or accepting adjustments while moving", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const pusher = new PocketPusher(
        world,
        { x: 0, y: 0.02, z: 0 },
        { x: 1, z: 0 },
        1,
        { parkAbove: true },
      );
      const before = pusher.body.translation();
      expect(() => pusher.align({ x: 0.013, y: 0.02, z: 0 })).toThrow();
      pusher.align({ x: 0.004, y: 0.02, z: -0.003 });
      expect(pusher.body.translation()).toEqual(before);
      pusher.stage();
      expect(() => pusher.align({ x: 0, y: 0.02, z: 0 })).toThrow();
      for (let i = 0; i < 200 && pusher.phase !== "staged"; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      expect(pusher.phase).toBe("staged");
      expect(pusher.body.translation().x).toBeCloseTo(-0.026, 4);
      expect(pusher.body.translation().z).toBeCloseTo(-0.003, 4);
    } finally {
      world.free();
    }
  });
  it("cancels a previously queued movement when a later sweep is invalid", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const pusher = new PocketPusher(
        world,
        { x: 0, y: 0.02, z: 0 },
        { x: 1, z: 0 },
      );
      const initial = pusher.body.translation();
      pusher.stage();
      pusher.step(world.timestep, []);
      expect(() =>
        pusher.step(world.timestep, [
          { from: initial, to: initial, radius: NaN },
        ]),
      ).toThrow("Invalid ball sweep");
      world.step();
      expect(pusher.body.translation()).toEqual(initial);
    } finally {
      world.free();
    }
  });
  it("stops for an arriving selected ball during staging and for a follower during drive", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const pusher = new PocketPusher(
        world,
        { x: 0, y: 0.02, z: 0 },
        { x: 1, z: 0 },
      );
      pusher.stage();
      const initial = pusher.body.translation();
      const arriving = {
        from: { x: -0.03, y: 0.02, z: -0.14 },
        to: { x: -0.03, y: 0.02, z: 0 },
        radius: 0.0135,
      };
      expect(pusher.step(world.timestep, [arriving], arriving)).toBe(true);
      world.step();
      expect(pusher.body.translation()).toEqual(initial);
      for (let i = 0; i < 120; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      expect(pusher.phase).toBe("staged");
      pusher.drive();
      const plate = pusher.body.translation();
      const follower = {
        from: { x: plate.x - 0.08, y: plate.y, z: plate.z },
        to: { x: plate.x + 0.01, y: plate.y, z: plate.z },
        radius: 0.0135,
      };
      expect(pusher.step(world.timestep, [follower], follower)).toBe(true);
      world.step();
      expect(pusher.body.translation()).toEqual(plate);
    } finally {
      world.free();
    }
  });
  it("does not advance into an occupied sweep, even if a target was queued before physics", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const pusher = new PocketPusher(
        world,
        { x: 0, y: 0.02, z: 0 },
        { x: 1, z: 0 },
      );
      const before = pusher.body.translation();
      pusher.stage();
      pusher.step(world.timestep, []);
      pusher.step(world.timestep, [
        { from: before, to: before, radius: 0.0135 },
      ]);
      world.step();
      expect(pusher.body.translation()).toEqual(before);
      for (let i = 0; i < 120; i++) {
        pusher.step(world.timestep, [
          { from: before, to: before, radius: 0.0135 },
        ]);
        world.step();
      }
      expect(pusher.phase).toBe("staging");
      for (let i = 0; i < 120; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      expect(pusher.phase).toBe("staged");
    } finally {
      world.free();
    }
  });
  it("parks outside the approach, stages behind the ball and drives it by contact", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.5, 0.005, 0.5).setTranslation(
          0,
          -0.005,
          0,
        ),
      );
      const pusher = new PocketPusher(
        world,
        { x: 0, y: 0.02, z: 0 },
        { x: 1, z: 0 },
      );
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0, 0.0135, 0)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      pusher.stage();
      for (let i = 0; i < 120; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      expect(pusher.phase).toBe("staged");
      expect(Math.abs(ball.translation().x)).toBeLessThan(0.005);
      pusher.drive();
      let contact = false;
      for (let i = 0; i < 400; i++) {
        const from = ball.translation(),
          velocity = ball.linvel();
        const target = {
          from,
          to: {
            x: from.x + velocity.x * world.timestep,
            y: from.y + velocity.y * world.timestep,
            z: from.z + velocity.z * world.timestep,
          },
          radius: 0.0135,
        };
        pusher.step(world.timestep, [target], target);
        world.step();
        world.contactPair(pusher.collider, collider, (manifold) => {
          if (manifold.numSolverContacts()) contact = true;
        });
      }
      expect(contact).toBe(true);
      expect(ball.translation().x).toBeGreaterThan(0.1);
      expect(pusher.phase).toBe("parked");
    } finally {
      world.free();
    }
  });
  it("rejects a drive timestep too long to protect the target", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    try {
      const pusher = new PocketPusher(
        world,
        { x: 0, y: 0.02, z: 0 },
        { x: 1, z: 0 },
      );
      pusher.stage();
      expect(() => pusher.step(0.09, [])).toThrow("Invalid timestep");
    } finally {
      world.free();
    }
  });
  it("does not drive into a selected ball that is rebounding toward the plate", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const pusher = new PocketPusher(
        world,
        { x: 0, y: 0.02, z: 0 },
        { x: 1, z: 0 },
      );
      pusher.stage();
      for (let i = 0; i < 120; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      pusher.drive();
      const plate = pusher.body.translation();
      const target = {
        from: { x: plate.x + 0.03, y: plate.y, z: plate.z },
        to: { x: plate.x + 0.02, y: plate.y, z: plate.z },
        radius: 0.0135,
      };
      expect(pusher.step(world.timestep, [target], target)).toBe(true);
      world.step();
      expect(pusher.body.translation()).toEqual(plate);
    } finally {
      world.free();
    }
  });
  it("lets the plate retract from a resting ball touching its front face", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const pusher = new PocketPusher(
        world,
        { x: 0, y: 0.02, z: 0 },
        { x: 1, z: 0 },
      );
      pusher.stage();
      for (let i = 0; i < 120; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      pusher.drive();
      for (let i = 0; i < 120 && pusher.phase === "driving"; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      expect(pusher.phase).toBe("retracting");
      const plate = pusher.body.translation();
      const position = { x: plate.x + 0.01749, y: plate.y, z: plate.z };
      const target = { from: position, to: position, radius: 0.0135 };
      expect(pusher.step(world.timestep, [target], target)).toBe(false);
      world.step();
      expect(pusher.body.translation().x).toBeLessThan(plate.x);
    } finally {
      world.free();
    }
  });
});
