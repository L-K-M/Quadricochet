import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { OneWayFlap } from "../src/physics/one-way-flap";

beforeAll(async () => {
  await RAPIER.init();
});

describe("physical one-way flap", () => {
  it.each(["timestep", "traffic", "traffic after blocker"] as const)(
    "clears a pending rotation when a replacement %s is invalid",
    (invalid) => {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
      world.timestep = 1 / 480;
      try {
        const flap = new OneWayFlap(
          world,
          { x: 0, y: 0.05, z: 0 },
          { x: 0, y: 0, z: 0, w: 1 },
        );
        const before = flap.body.rotation();
        flap.requestOpen(true);
        expect(flap.step(world.timestep, [])).toBe(false);
        const ball = {
          from: { x: 0, y: 0.03, z: 0 },
          to: { x: 0, y: 0.03, z: 0 },
          radius: NaN,
        };
        expect(() =>
          flap.step(
            invalid === "timestep" ? NaN : world.timestep,
            invalid === "traffic"
              ? [ball]
              : invalid === "traffic after blocker"
                ? [{ ...ball, radius: 0.0135 }, ball]
                : [],
          ),
        ).toThrow(RangeError);
        world.step();
        const after = flap.body.rotation();
        for (const axis of ["x", "y", "z", "w"] as const)
          expect(after[axis]).toBeCloseTo(before[axis], 6);
        expect(flap.step(world.timestep, [])).toBe(false);
        world.step();
        expect(flap.openness).toBeGreaterThan(0);
      } finally {
        world.free();
      }
    },
  );
  it("opens for an outgoing ball and blocks a returning ball", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(1, 0.005, 0.2).setTranslation(0, -0.005, 0),
      );
      const flap = new OneWayFlap(
        world,
        { x: 0, y: 0.05, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
      );
      flap.requestOpen(true);
      for (let i = 0; i < 60; i++) {
        flap.step(world.timestep, []);
        world.step();
      }
      expect(flap.openness).toBeCloseTo(1);
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.12, 0.0135, 0)
          .setLinvel(2, 0, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      let peak = -Infinity;
      for (let i = 0; i < 480; i++) {
        flap.step(world.timestep, []);
        world.step();
        peak = Math.max(peak, ball.translation().x);
      }
      expect(peak).toBeGreaterThan(0.1);
      world.removeRigidBody(ball);
      flap.requestOpen(false);
      for (let i = 0; i < 60; i++) {
        flap.step(world.timestep, []);
        world.step();
      }
      expect(flap.openness).toBeCloseTo(0);
      const returning = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0.1, 0.0135, 0)
          .setLinvel(-1, 0, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        returning,
      );
      let low = Infinity;
      for (let i = 0; i < 480; i++) {
        world.step();
        low = Math.min(low, returning.translation().x);
      }
      expect(low).toBeGreaterThan(0.01);
    } finally {
      world.free();
    }
  });
  it("backs away from a ball that arrives beneath it mid-swing", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const flap = new OneWayFlap(
        world,
        { x: 0, y: 0.05, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
      );
      flap.requestOpen(true);
      for (let i = 0; i < 60; i++) {
        flap.step(world.timestep, []);
        world.step();
      }
      flap.requestOpen(false);
      for (let i = 0; i < 24; i++) {
        flap.step(world.timestep, []);
        world.step();
      }
      expect(flap.openness).toBeCloseTo(0.5, 1);
      // 15 degrees off the closed position, 35 mm from the hinge: inside
      // the rest of the closing sweep and clear of the opening one.
      const beneath = {
        x: 0.035 * Math.sin(Math.PI / 12),
        y: 0.05 - 0.035 * Math.cos(Math.PI / 12),
        z: 0,
      };
      const below = [{ from: beneath, to: beneath, radius: 0.0135 }];
      for (let i = 0; i < 60; i++) {
        expect(flap.step(world.timestep, below)).toBe(true);
        world.step();
      }
      expect(flap.openness).toBeCloseTo(1);
      // Once the ball leaves, the requested close completes.
      for (let i = 0; i < 60; i++) {
        flap.step(world.timestep, []);
        world.step();
      }
      expect(flap.openness).toBeCloseTo(0);
      // A ball above a part-open flap still stops it in both directions.
      flap.requestOpen(true);
      for (let i = 0; i < 24; i++) {
        flap.step(world.timestep, []);
        world.step();
      }
      const held = flap.openness;
      const above = {
        x: 0.035 * Math.sin((5 * Math.PI) / 12),
        y: 0.05 - 0.035 * Math.cos((5 * Math.PI) / 12),
        z: 0,
      };
      for (const open of [true, false]) {
        flap.requestOpen(open);
        for (let i = 0; i < 30; i++) {
          expect(
            flap.step(world.timestep, [
              { from: above, to: above, radius: 0.0135 },
            ]),
          ).toBe(true);
          world.step();
        }
        expect(flap.openness).toBeCloseTo(held, 6);
      }
    } finally {
      world.free();
    }
  });
  it("holds its physical pose while a ball crosses the motor envelope", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const flap = new OneWayFlap(
        world,
        { x: 0, y: 0.05, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
      );
      flap.requestOpen(true);
      const crossing = [
        {
          from: { x: -0.1, y: 0.02, z: 0 },
          to: { x: 0.1, y: 0.02, z: 0 },
          radius: 0.0135,
        },
      ];
      for (let i = 0; i < 60; i++) {
        expect(flap.step(world.timestep, crossing)).toBe(true);
        world.step();
      }
      expect(flap.openness).toBeCloseTo(0);
      for (let i = 0; i < 60; i++) {
        flap.step(world.timestep, []);
        world.step();
      }
      expect(flap.openness).toBeCloseTo(1);
    } finally {
      world.free();
    }
  });
});
