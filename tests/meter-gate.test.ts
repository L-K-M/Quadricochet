import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { MeterGate } from "../src/physics/meter-gate";

beforeAll(async () => {
  await RAPIER.init();
});

describe("physical metering stop", () => {
  it("cancels a pending move when a replacement step is invalid", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    try {
      const gate = new MeterGate(
        world,
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: 0.005, y: 0.025, z: 0.04 },
        0.09,
        0.1,
      );
      gate.requestOpen(true);
      gate.step(0.01, []);
      expect(() => gate.step(Number.NaN, [])).toThrow("timestep");
      world.step();
      expect(gate.openness).toBeCloseTo(0, 6);
      gate.step(0.01, []);
      expect(() =>
        gate.step(0.01, [
          {
            from: { x: NaN, y: 0, z: 0 },
            to: { x: 0, y: 0, z: 0 },
            radius: 0.0135,
          },
        ]),
      ).toThrow("ball sweep");
      world.step();
      expect(gate.openness).toBeCloseTo(0, 6);
    } finally {
      world.free();
    }
  });
  it("stops when a fast ball crosses the side of the moving slab", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const gate = new MeterGate(
        world,
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: 0.003, y: 0.025, z: 0.022 },
        0.07,
        0.1,
      );
      gate.requestOpen(true);
      for (let step = 0; step < 60; step++) {
        gate.step(world.timestep, []);
        world.step();
      }
      gate.requestOpen(false);
      const before = gate.openness;
      expect(
        gate.step(world.timestep, [
          {
            from: { x: 0, y: 0.07, z: -0.05 },
            to: { x: 0, y: 0.07, z: 0 },
            radius: 0.0135,
          },
        ]),
      ).toBe(true);
      world.step();
      expect(gate.openness).toBeCloseTo(before, 6);
    } finally {
      world.free();
    }
  });
  it("blocks a rolling ball when closed and allows it through when retracted", () => {
    for (const open of [false, true]) {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
      world.timestep = 1 / 480;
      try {
        const gate = new MeterGate(
          world,
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: 0, w: 1 },
          { x: 0.005, y: 0.025, z: 0.04 },
          -0.09,
          0.1,
        );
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
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0),
          ball,
        );
        for (let i = 0; i < 240; i++) {
          gate.step(world.timestep, []);
          world.step();
        }
        if (open) expect(ball.translation().x).toBeGreaterThan(0.1);
        else expect(ball.translation().x).toBeLessThan(-0.017);
      } finally {
        world.free();
      }
    }
  });
  it("halts motion for a ball crossing the swept envelope and resumes after it clears", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    try {
      const gate = new MeterGate(
        world,
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: 0.005, y: 0.025, z: 0.04 },
        -0.09,
        0.1,
      );
      gate.requestOpen(true);
      gate.step(0.025, []);
      world.timestep = 0.025;
      world.step();
      expect(gate.openness).toBeCloseTo(0.25);
      expect(
        gate.step(0.025, [
          {
            from: { x: -0.1, y: -0.06, z: 0 },
            to: { x: 0.1, y: -0.06, z: 0 },
            radius: 0.0135,
          },
        ]),
      ).toBe(true);
      world.step();
      expect(gate.openness).toBeCloseTo(0.25);
      gate.step(0.075, []);
      world.timestep = 0.075;
      world.step();
      expect(gate.openness).toBeCloseTo(1);
      gate.requestOpen(false);
      expect(
        gate.step(0.1, [
          {
            from: { x: 0, y: 0, z: 0 },
            to: { x: 0, y: 0, z: 0 },
            radius: 0.0135,
          },
        ]),
      ).toBe(true);
      world.step();
      expect(gate.openness).toBeCloseTo(1);
      gate.step(0.1, []);
      world.timestep = 0.1;
      world.step();
      expect(gate.openness).toBeCloseTo(0);
    } finally {
      world.free();
    }
  });
  it("opens to release a real ball held against its side", () => {
    const world = new RAPIER.World({ x: 1, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const gate = new MeterGate(
        world,
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: 0.005, y: 0.025, z: 0.04 },
        -0.09,
        0.1,
      );
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.05, 0, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      const step = () => {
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
        world.step();
        return blocked;
      };
      for (let i = 0; i < 300; i++) expect(step()).toBe(false);
      expect(ball.translation().x).toBeLessThan(-0.017);
      gate.requestOpen(true);
      for (let i = 0; i < 480; i++) step();
      expect(gate.openness).toBeCloseTo(1);
      expect(gate.body.translation().y).toBeCloseTo(-0.09, 4);
      expect(ball.translation().x).toBeGreaterThan(0.1);
    } finally {
      world.free();
    }
  });
  it("uses the real pose if called twice before physics and excludes clear box corners", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    try {
      const gate = new MeterGate(
        world,
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: 0.005, y: 0.025, z: 0.04 },
        -0.09,
        0.1,
      );
      gate.requestOpen(true);
      expect(gate.step(0.025, [])).toBe(false);
      const p = { x: 0, y: -0.035, z: 0 };
      expect(gate.step(0.025, [{ from: p, to: p, radius: 0.0135 }])).toBe(true);
      world.step();
      expect(gate.body.translation().y).toBeCloseTo(0);
      const clear = { x: 0.018, y: -0.035, z: 0.053 };
      expect(
        gate.step(0.025, [{ from: clear, to: clear, radius: 0.0135 }]),
      ).toBe(false);
      world.step();
      expect(gate.body.translation().y).toBeLessThan(-0.02);
    } finally {
      world.free();
    }
  });
  it("holds a real closing gate away from an obstructing ball, then resumes", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const gate = new MeterGate(
        world,
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: 0.005, y: 0.025, z: 0.04 },
        -0.09,
        0.1,
      );
      gate.requestOpen(true);
      for (let i = 0; i < 60; i++) {
        gate.step(world.timestep, []);
        world.step();
      }
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0, 0),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      gate.requestOpen(false);
      let blocked = false;
      for (let i = 0; i < 120; i++) {
        const p = ball.translation();
        const held = gate.step(world.timestep, [
          { from: p, to: p, radius: 0.0135 },
        ]);
        blocked = blocked || held;
        world.step();
      }
      expect(blocked).toBe(true);
      expect(gate.body.translation().y).toBeLessThan(-0.038);
      expect(
        Math.hypot(ball.linvel().x, ball.linvel().y, ball.linvel().z),
      ).toBeLessThan(0.01);
      ball.setTranslation({ x: 0.2, y: 0, z: 0 }, true);
      for (let i = 0; i < 60; i++) {
        const p = ball.translation();
        gate.step(world.timestep, [{ from: p, to: p, radius: 0.0135 }]);
        world.step();
      }
      expect(gate.openness).toBeCloseTo(0);
    } finally {
      world.free();
    }
  });
  it("opens along the local axis of a rotated gate with positive travel", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const gate = new MeterGate(
        world,
        { x: 0.2, y: 0.1, z: -0.3 },
        { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 },
        { x: 0.005, y: 0.025, z: 0.04 },
        0.09,
        0.1,
      );
      gate.requestOpen(true);
      for (let i = 0; i < 60; i++) {
        gate.step(world.timestep, []);
        world.step();
      }
      expect(gate.openness).toBeCloseTo(1);
      expect(gate.body.translation().x).toBeCloseTo(0.11, 4);
      expect(gate.body.translation().y).toBeCloseTo(0.1, 4);
      gate.requestOpen(false);
      const sweep = [
        {
          from: { x: 0.2, y: 0.1, z: -0.3 },
          to: { x: 0.2, y: 0.1, z: -0.3 },
          radius: 0.0135,
        },
      ];
      expect(gate.step(0.1, sweep)).toBe(true);
      world.step();
      expect(gate.openness).toBeCloseTo(1);
    } finally {
      world.free();
    }
  });
});
