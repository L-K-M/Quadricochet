import { describe, expect, it } from "vitest";
import { parseReplay, type Replay } from "../src/input/replay";
const h = "a".repeat(64);
function replay(): Replay {
  return {
    header: {
      format: 1,
      appVersion: "0.1",
      build: "b",
      engine: "e",
      tableHash: h,
      rulesHash: h,
      assetHash: h,
      seed: 4,
      prngVersion: 1,
      mode: "competitive",
      baseCount: 4,
      microsteps: 2,
      tickRate: 240,
      inputVersion: 1,
      seats: [1, 2, 3, 4],
      rotation: 0,
      initialHash: h,
      finalTick: 10,
      finalHash: h,
    },
    commands: [
      { tick: 1, sequence: 0, player: 1, action: "left", pressed: true },
    ],
    checkpoints: [],
    markers: [],
  };
}
const expected = {
  appVersion: "0.1",
  build: "b",
  engine: "e",
  tableHash: h,
  rulesHash: h,
  assetHash: h,
  inputVersion: 1,
  prngVersion: 1,
  microsteps: 2,
};
describe("replay import", () => {
  it("accepts a matching version and rejects incompatible configuration", () => {
    const r = replay();
    expect(parseReplay(JSON.stringify(r), expected)).toEqual(r);
    expect(() =>
      parseReplay(JSON.stringify(r), { ...expected, build: "other" }),
    ).toThrow("Incompatible");
    expect(() =>
      parseReplay(JSON.stringify(r), { ...expected, appVersion: "other" }),
    ).toThrow("Incompatible replay appVersion");
  });
  it("rejects a two-step replay when the selected configuration uses four", () => {
    expect(() =>
      parseReplay(JSON.stringify(replay()), { ...expected, microsteps: 4 }),
    ).toThrow("Incompatible replay microsteps");
  });
  it("rejects malformed command order and invalid schema", () => {
    const r = replay();
    r.commands.push({ ...r.commands[0], tick: 0, sequence: 1 });
    expect(() => parseReplay(JSON.stringify(r), expected)).toThrow();
    expect(() => parseReplay("{", expected)).toThrow();
  });
  it("rejects a command at the final state boundary", () => {
    const r = replay();
    r.commands[0] = { ...r.commands[0], tick: r.header.finalTick };
    expect(() => parseReplay(JSON.stringify(r), expected)).toThrow(/command/);
  });
  it("rejects missing build and engine identities even when the caller matches them", () => {
    for (const key of ["build", "engine"] as const) {
      const r = replay();
      r.header[key] = "";
      expect(() =>
        parseReplay(JSON.stringify(r), { ...expected, [key]: "" }),
      ).toThrow(/header/);
    }
  });
  it("rejects contradictory boundary hashes and competitive overruns", () => {
    for (const tick of [0, 10]) {
      const r = replay();
      r.checkpoints.push({ tick, hash: "b".repeat(64) });
      expect(() => parseReplay(JSON.stringify(r), expected)).toThrow(
        /checkpoint/,
      );
    }
    const r = replay();
    r.header.finalTick = 43201;
    expect(() => parseReplay(JSON.stringify(r), expected)).toThrow(/header/);
    r.header.finalTick = 0;
    r.header.finalHash = "b".repeat(64);
    r.commands = [];
    expect(() => parseReplay(JSON.stringify(r), expected)).toThrow(/header/);
  });
  it("requires a complete same-tick pause timeline", () => {
    for (const markers of [
      [{ tick: 2, kind: "resume" }],
      [
        { tick: 2, kind: "pause" },
        { tick: 3, kind: "resume" },
      ],
      [{ tick: 2, kind: "pause" }],
    ] as const) {
      const r = replay();
      r.markers = [...markers];
      expect(() => parseReplay(JSON.stringify(r), expected)).toThrow(
        /marker|paused/,
      );
    }
  });
  it("rejects unknown fields in a versioned replay schema", () => {
    const r = replay();
    r.commands[0] = { ...r.commands[0], extra: true } as (typeof r.commands)[0];
    expect(() => parseReplay(JSON.stringify(r), expected)).toThrow(/command/);
  });
});
