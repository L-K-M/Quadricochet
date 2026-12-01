import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { SwingGate } from "../src/physics/swing-gate";

beforeAll(async () => {
  await RAPIER.init();
});

describe("above-floor swing gate", () => {
  it.each(["timestep", "traffic", "traffic after blocker"] as const)(
    "clears a pending motion when a replacement %s is invalid",
    (invalid) => {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
      world.timestep = 1 / 480;
      try {
        const gate = new SwingGate(world, { x: 0, y: 0.245, z: -0.03 });
        const beforePosition = gate.body.translation();
        const beforeRotation = gate.body.rotation();
        gate.requestOpen(true);
        expect(gate.step(world.timestep, [])).toBe(false);
        const ball = {
          from: { x: 0, y: 0.245, z: 0 },
          to: { x: 0, y: 0.245, z: 0 },
          radius: NaN,
        };
        expect(() =>
          gate.step(
            invalid === "timestep" ? NaN : world.timestep,
            invalid === "traffic"
              ? [ball]
              : invalid === "traffic after blocker"
                ? [{ ...ball, radius: 0.0135 }, ball]
                : [],
          ),
        ).toThrow(RangeError);
        world.step();
        expect(gate.openness).toBeCloseTo(0, 6);
        const afterPosition = gate.body.translation();
        const afterRotation = gate.body.rotation();
        for (const axis of ["x", "y", "z"] as const)
          expect(afterPosition[axis]).toBeCloseTo(beforePosition[axis], 6);
        for (const axis of ["x", "y", "z", "w"] as const)
          expect(afterRotation[axis]).toBeCloseTo(beforeRotation[axis], 6);
        expect(gate.step(world.timestep, [])).toBe(false);
        world.step();
        expect(gate.openness).toBeGreaterThan(0);
      } finally {
        world.free();
      }
    },
  );
  it("accounts for a thick leaf and ignores balls beyond its reach", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    try {
      const gate = new SwingGate(
        world,
        { x: 0, y: 0, z: 0 },
        0.04,
        0.1,
        undefined,
        1,
        0.01,
      );
      gate.requestOpen(true);
      const stationary = (x: number, y: number, z: number) => ({
        from: { x, y, z },
        to: { x, y, z },
        radius: 0.0135,
      });
      expect(gate.step(1 / 480, [stationary(-0.022, 0, 0)])).toBe(true);
      expect(gate.step(1 / 480, [stationary(0.055, 0, 0.05)])).toBe(false);
      expect(
        gate.step(1 / 480, [
          {
            from: { x: -0.1, y: 0, z: 0.1 },
            to: { x: 0.1, y: 0, z: 0.1 },
            radius: 0.0135,
          },
        ]),
      ).toBe(false);
    } finally {
      world.free();
    }
  });
  it("blocks a ball when closed and lets it pass when physically swung open", () => {
    for (const open of [false, true]) {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
      world.timestep = 1 / 480;
      try {
        const gate = new SwingGate(world, { x: 0, y: 0, z: -0.03 });
        gate.requestOpen(open);
        for (let i = 0; i < 60; i++) {
          gate.step(world.timestep, []);
          world.step();
        }
        const ball = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(-0.1, 0, 0)
            .setLinvel(0.5, 0, 0)
            .setCcdEnabled(true),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
          ball,
        );
        for (let i = 0; i < 240; i++) {
          gate.step(world.timestep, []);
          world.step();
        }
        if (open) expect(ball.translation().x).toBeGreaterThan(0.09);
        else expect(ball.translation().x).toBeLessThan(-0.017);
      } finally {
        world.free();
      }
    }
  });
  it("holds the whole stroke for an approaching ball and ignores a lower ball", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const gate = new SwingGate(world, { x: 0, y: 0.245, z: -0.03 });
      gate.requestOpen(true);
      const crossing = [
        {
          from: { x: -0.1, y: 0.235, z: 0 },
          to: { x: 0.1, y: 0.235, z: 0 },
          radius: 0.0135,
        },
      ];
      for (let i = 0; i < 60; i++) {
        expect(gate.step(world.timestep, crossing)).toBe(true);
        world.step();
      }
      expect(gate.openness).toBeCloseTo(0);
      const lower = [
        {
          from: { x: -0.1, y: 0.1305, z: 0 },
          to: { x: 0.1, y: 0.1305, z: 0 },
          radius: 0.0135,
        },
      ];
      for (let i = 0; i < 60; i++) {
        expect(gate.step(world.timestep, lower)).toBe(false);
        world.step();
      }
      expect(gate.openness).toBeCloseTo(1);
    } finally {
      world.free();
    }
  });
  it("does not contact or block an actual ground ball under the moving gate", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(1, 0.005, 1).setTranslation(0, 0.112, 0),
      );
      const gate = new SwingGate(world, { x: 0, y: 0.245, z: -0.03 });
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.15, 0.1305, 0)
          .setLinvel(0.5, 0, 0)
          .setCcdEnabled(true),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      gate.requestOpen(true);
      let touches = 0;
      for (let i = 0; i < 480; i++) {
        const p = ball.translation(),
          v = ball.linvel();
        const blocked = gate.step(world.timestep, [
          {
            from: p,
            to: {
              x: p.x + v.x * world.timestep,
              y: p.y + v.y * world.timestep,
              z: p.z + v.z * world.timestep,
            },
            radius: 0.0135,
          },
        ]);
        expect(blocked).toBe(false);
        world.step();
        world.contactPair(gate.collider, collider, (manifold) => {
          touches += manifold.numSolverContacts();
        });
      }
      expect(gate.openness).toBeCloseTo(1);
      expect(touches).toBe(0);
      expect(ball.translation().x).toBeGreaterThan(0.1);
    } finally {
      world.free();
    }
  });
});
