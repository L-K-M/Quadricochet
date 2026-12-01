import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { MeterGate } from "../src/physics/meter-gate";
import { PocketPusher } from "../src/physics/pocket-pusher";
import { MechanismWatchdog } from "../src/core/mechanism-watchdog";

beforeAll(async () => {
  await RAPIER.init();
});

describe("meter gate replay state", () => {
  it("captures request and motion progress with a detached body pose", () => {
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
      expect(gate.replayState()).toMatchObject({ fraction: 0, requested: 0 });
      gate.requestOpen(true);
      const queued = gate.replayState();
      expect(queued).toMatchObject({ fraction: 0, requested: 1 });
      gate.step(0.025, []);
      const moving = gate.replayState();
      expect(moving.fraction).toBeCloseTo(0.25);
      expect(moving.requested).toBe(1);
      expect(moving.body.position).toEqual({ x: 0, y: 0, z: 0 });
      expect(moving.body.nextPosition.y).toBeCloseTo(-0.0225, 6);
      for (const key of [
        "position",
        "rotation",
        "nextPosition",
        "nextRotation",
        "velocity",
        "angularVelocity",
      ] as const)
        expect(Object.keys(moving.body)).toContain(key);
      const baseline = gate.replayState();
      queued.requested = 0;
      queued.fraction = 1;
      moving.fraction = 0;
      moving.body.position.x = 99;
      moving.body.nextPosition.y = 99;
      moving.body.velocity.x = 99;
      expect(gate.replayState()).toEqual(baseline);
      expect(gate.replayState()).not.toBe(gate.replayState());
    } finally {
      world.free();
    }
  });
});

describe("pocket pusher replay state", () => {
  it("captures aligned destinations and phase with detached copies", () => {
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
      const initial = pusher.replayState();
      expect(initial).toMatchObject({
        phase: "parked",
        holding: { x: 0, y: 0.02, z: 0 },
        parked: { x: -0.03, y: 0.1, z: 0 },
        staged: { x: -0.03, y: 0.02, z: 0 },
        driven: { x: 0.15, y: 0.02, z: 0 },
      });
      expect(initial.body.position.x).toBeCloseTo(initial.parked.x, 6);
      expect(initial.body.position.y).toBeCloseTo(initial.parked.y, 6);
      expect(initial.body.position.z).toBeCloseTo(initial.parked.z, 6);
      pusher.align({ x: 0.004, y: 0.02, z: -0.003 });
      const aligned = pusher.replayState();
      expect(aligned.holding).toEqual({ x: 0.004, y: 0.02, z: -0.003 });
      expect(aligned.parked).toEqual({ x: -0.026, y: 0.1, z: -0.003 });
      expect(aligned.staged).toEqual({ x: -0.026, y: 0.02, z: -0.003 });
      expect(aligned.driven).toEqual({ x: 0.154, y: 0.02, z: -0.003 });
      expect(aligned.body.position.x).toBeCloseTo(initial.parked.x, 6);
      expect(aligned.body.position.y).toBeCloseTo(initial.parked.y, 6);
      expect(aligned.body.position.z).toBeCloseTo(initial.parked.z, 6);
      pusher.stage();
      expect(pusher.replayState().phase).toBe("staging");
      for (let i = 0; i < 200 && pusher.phase !== "staged"; i++) {
        pusher.step(world.timestep, []);
        world.step();
      }
      const staged = pusher.replayState();
      expect(staged.phase).toBe("staged");
      expect(staged.body.position.x).toBeCloseTo(staged.staged.x, 6);
      expect(staged.body.position.y).toBeCloseTo(staged.staged.y, 6);
      expect(staged.body.position.z).toBeCloseTo(staged.staged.z, 6);
      pusher.drive();
      expect(pusher.replayState().phase).toBe("driving");
      const baseline = pusher.replayState();
      initial.holding.x = 99;
      initial.parked.x = 99;
      aligned.staged.z = 99;
      aligned.driven.y = 99;
      staged.body.position.x = 99;
      staged.body.velocity.x = 99;
      expect(pusher.replayState()).toEqual(baseline);
    } finally {
      world.free();
    }
  });
});

describe("mechanism watchdog replay state", () => {
  it("captures every timer field and detaches them from later advances", () => {
    const watch = new MechanismWatchdog();
    expect(watch.replayState()).toEqual({
      progressTick: null,
      lastTick: -1,
      lastRetry: -Infinity,
      searched: false,
      recovered: false,
    });
    watch.begin(20);
    watch.advance(520, true);
    const progressing = watch.replayState();
    expect(progressing).toEqual({
      progressTick: 520,
      lastTick: 520,
      lastRetry: 520,
      searched: false,
      recovered: false,
    });
    watch.advance(3020);
    const stalled = watch.replayState();
    expect(stalled).toEqual({
      progressTick: 520,
      lastTick: 3020,
      lastRetry: 3020,
      searched: true,
      recovered: false,
    });
    watch.advance(7220);
    const recovered = watch.replayState();
    expect(recovered).toEqual({
      progressTick: 520,
      lastTick: 7220,
      lastRetry: 7220,
      searched: true,
      recovered: true,
    });
    progressing.progressTick = null;
    progressing.lastTick = -5;
    progressing.lastRetry = -5;
    progressing.searched = true;
    progressing.recovered = true;
    stalled.searched = false;
    expect(watch.replayState()).toEqual(recovered);
    watch.end();
    expect(watch.replayState()).toEqual({ ...recovered, progressTick: null });
  });
});
