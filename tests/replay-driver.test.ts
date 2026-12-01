import { describe, expect, it } from "vitest";
import { ReplayDriver, type ReplayTarget } from "../src/input/replay-driver";
import type { Replay } from "../src/input/replay";

const hashes = ["a", "b", "c"].map((c) => c.repeat(64));
const replay = (): Replay => ({
  header: {
    format: 1,
    appVersion: "0.1",
    build: "build",
    engine: "engine",
    tableHash: hashes[0],
    rulesHash: hashes[0],
    assetHash: hashes[0],
    seed: 4,
    prngVersion: 1,
    mode: "competitive",
    baseCount: 4,
    microsteps: 4,
    tickRate: 240,
    inputVersion: 1,
    seats: [1, 2, 3, 4],
    rotation: 0,
    initialHash: hashes[0],
    finalTick: 2,
    finalHash: hashes[2],
  },
  commands: [
    { tick: 1, sequence: 0, player: 1, action: "left", pressed: true },
    { tick: 1, sequence: 1, player: 1, action: "left", pressed: false },
  ],
  checkpoints: [
    { tick: 0, hash: hashes[0] },
    { tick: 1, hash: hashes[1] },
    { tick: 2, hash: hashes[2] },
  ],
  markers: [
    { tick: 1, kind: "pause" },
    { tick: 1, kind: "reconnect" },
    { tick: 1, kind: "resume" },
  ],
});

function target() {
  const events: string[] = [];
  const state: ReplayTarget & { tick: number } = {
    tick: 0,
    stateHash: () => hashes[state.tick],
    marker: (kind) => {
      events.push(kind);
      return undefined;
    },
    applyCommand: (command) => {
      events.push(`command:${command.pressed}`);
      return undefined;
    },
    step: () => {
      events.push(`tick:${state.tick}`);
      state.tick++;
      return true;
    },
  };
  return { state, events };
}

describe("replay tick driver", () => {
  it("checks boundaries and delivers pause markers and commands in tick order", () => {
    const r = replay(),
      { state, events } = target(),
      driver = new ReplayDriver(JSON.stringify(r), r.header, state);
    expect(driver.advance()).toBe(true);
    expect(state.tick).toBe(1);
    expect(driver.advance()).toBe(true);
    expect(driver.done).toBe(true);
    expect(driver.advance()).toBe(false);
    expect(events).toEqual([
      "tick:0",
      "pause",
      "reconnect",
      "resume",
      "command:true",
      "command:false",
      "tick:1",
    ]);
  });

  it("fails closed on checkpoint and final state mismatch", () => {
    const r = replay();
    r.checkpoints[1].hash = "d".repeat(64);
    const state = target().state;
    const driver = new ReplayDriver(JSON.stringify(r), r.header, state);
    driver.advance();
    expect(() => driver.advance()).toThrow(/checkpoint mismatch/);
    expect(() => driver.advance()).toThrow(/failed/);

    const second = replay();
    second.checkpoints.pop();
    second.header.finalHash = "d".repeat(64);
    const next = new ReplayDriver(
      JSON.stringify(second),
      second.header,
      target().state,
    );
    next.advance();
    expect(() => next.advance()).toThrow(/final state hash/);
  });

  it("rejects target tick jumps and incomplete simulation steps", () => {
    const r = replay(),
      state = target().state,
      driver = new ReplayDriver(JSON.stringify(r), r.header, state);
    state.tick = 1;
    expect(() => driver.advance()).toThrow(/outside playback/);

    const other = target().state;
    other.step = () => false;
    const stalled = new ReplayDriver(JSON.stringify(r), r.header, other);
    expect(() => stalled.advance()).toThrow(/failed to advance/);
    expect(() => stalled.advance()).toThrow(/driver has failed/);
  });

  it("rejects reentrant and clock-changing callbacks without reporting success", () => {
    const r = replay(),
      state = target().state;
    state.marker = () => {
      driver.advance();
      return undefined;
    };
    const driver = new ReplayDriver(JSON.stringify(r), r.header, state);
    driver.advance();
    expect(() => driver.advance()).toThrow(/reentrant/);
    expect(driver.done).toBe(false);
    expect(state.tick).toBe(1);

    const changed = target().state;
    changed.marker = () => {
      changed.tick++;
      return undefined;
    };
    const second = new ReplayDriver(JSON.stringify(r), r.header, changed);
    second.advance();
    expect(() => second.advance()).toThrow(/callback changed tick/);
    expect(second.done).toBe(false);
  });

  it("fails immediately when a target supplies an async input callback", () => {
    const r = replay(),
      state = target().state;
    state.applyCommand = (async () => {
      throw new Error("async failure");
    }) as unknown as ReplayTarget["applyCommand"];
    const driver = new ReplayDriver(JSON.stringify(r), r.header, state);
    driver.advance();
    expect(() => driver.advance()).toThrow(/synchronous/);
    expect(driver.done).toBe(false);
    expect(() => driver.advance()).toThrow(/driver has failed/);
  });

  it("rejects an asynchronous state hash callback", () => {
    const r = replay(),
      state = target().state;
    state.stateHash = (async () => {
      throw new Error("async hash failure");
    }) as unknown as ReplayTarget["stateHash"];
    expect(() => new ReplayDriver(JSON.stringify(r), r.header, state)).toThrow(
      /hash must be synchronous/,
    );
  });

  it("finishes a valid zero-tick replay and rejects terminal commands", () => {
    const r = replay();
    r.header.finalTick = 0;
    r.header.finalHash = r.header.initialHash;
    r.commands = [];
    r.markers = [];
    r.checkpoints = [{ tick: 0, hash: hashes[0] }];
    const driver = new ReplayDriver(
      JSON.stringify(r),
      r.header,
      target().state,
    );
    expect(driver.done).toBe(true);
    expect(driver.advance()).toBe(false);
    r.commands.push({
      tick: 0,
      sequence: 0,
      player: 1,
      action: "left",
      pressed: true,
    });
    expect(
      () => new ReplayDriver(JSON.stringify(r), r.header, target().state),
    ).toThrow(/command/);
  });
});
