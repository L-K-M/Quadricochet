import { describe, expect, it } from "vitest";
import { ReplayRecorder } from "../src/input/replay-recorder";
import { parseReplay, type ReplayHeader } from "../src/input/replay";

const h = "a".repeat(64);
const header: Omit<ReplayHeader, "finalTick" | "finalHash"> = {
  format: 1,
  appVersion: "0.1",
  build: "build",
  engine: "engine",
  tableHash: h,
  rulesHash: h,
  assetHash: h,
  seed: 4,
  prngVersion: 1,
  mode: "competitive",
  baseCount: 4,
  microsteps: 4,
  tickRate: 240,
  inputVersion: 1,
  seats: [1, 2, 3, 4],
  rotation: 0,
  initialHash: h,
};

describe("recording authoritative replay input", () => {
  it("round-trips commands and same-tick pause markers without adding ticks", () => {
    const recorder = new ReplayRecorder(header);
    const command = {
      tick: 2,
      sequence: 0,
      player: 1 as const,
      action: "left" as const,
      pressed: true,
    };
    recorder.checkpoint(2, h);
    recorder.marker(2, "pause");
    recorder.marker(2, "reconnect");
    recorder.marker(2, "resume");
    recorder.recordCommand(command);
    command.pressed = false;
    const replay = recorder.finish(3, h);
    expect(replay.commands[0].pressed).toBe(true);
    expect(replay.markers.map((marker) => marker.tick)).toEqual([2, 2, 2]);
    expect(parseReplay(JSON.stringify(replay), header)).toEqual(replay);
    expect(() => recorder.marker(3, "pause")).toThrow(/finished/);
  });

  it("rejects bad ordering and cannot publish commands at the terminal boundary", () => {
    const recorder = new ReplayRecorder(header);
    recorder.recordCommand({
      tick: 4,
      sequence: 1,
      player: 1,
      action: "left",
      pressed: true,
    });
    expect(() =>
      recorder.recordCommand({
        tick: 3,
        sequence: 2,
        player: 1,
        action: "left",
        pressed: false,
      }),
    ).toThrow(/command/);
    expect(() => recorder.finish(4, h)).toThrow(/final tick/);
    expect(recorder.finish(5, h).commands).toHaveLength(1);
  });

  it("rejects incompatible checkpoint and marker bounds before publishing", () => {
    const recorder = new ReplayRecorder(header);
    recorder.checkpoint(5, h);
    recorder.marker(6, "pause");
    recorder.marker(6, "resume");
    expect(() => recorder.checkpoint(5, h)).toThrow(/checkpoint/);
    expect(() => recorder.marker(5, "resume")).toThrow(/marker/);
    expect(() => recorder.finish(5, h)).toThrow(/marker/);
    expect(recorder.finish(7, h).markers).toHaveLength(2);
  });

  it("rejects bad headers and cross-stream time travel immediately", () => {
    expect(() => new ReplayRecorder({ ...header, baseCount: 2 })).toThrow(
      /header/,
    );
    const recorder = new ReplayRecorder(header);
    recorder.checkpoint(5, h);
    recorder.marker(6, "pause");
    expect(() => recorder.marker(7, "resume")).toThrow(/marker/);
    expect(() => recorder.finish(7, h)).toThrow(/paused/);
    recorder.marker(6, "resume");
    expect(() =>
      recorder.recordCommand({
        tick: 3,
        sequence: 0,
        player: 1,
        action: "left",
        pressed: true,
      }),
    ).toThrow(/order/);
    expect(recorder.finish(7, h).header.finalTick).toBe(7);
  });

  it("snapshots command fields once before validating and storing them", () => {
    const recorder = new ReplayRecorder(header);
    let reads = 0;
    recorder.recordCommand({
      get tick() {
        return reads++ === 0 ? 0 : 1;
      },
      sequence: 0,
      player: 1,
      action: "left",
      pressed: true,
    });
    expect(reads).toBe(1);
    expect(() => recorder.marker(0, "pause")).toThrow(/order/);
    expect(recorder.finish(1, h).commands[0].tick).toBe(0);
  });

  it("does not allow a command getter to finish the recorder reentrantly", () => {
    const recorder = new ReplayRecorder(header);
    expect(() =>
      recorder.recordCommand({
        get tick() {
          recorder.finish(1, h);
          return 0;
        },
        sequence: 0,
        player: 1,
        action: "left",
        pressed: true,
      }),
    ).toThrow(/reentrant/);
    recorder.recordCommand({
      tick: 0,
      sequence: 0,
      player: 1,
      action: "left",
      pressed: true,
    });
    expect(recorder.finish(1, h).commands).toHaveLength(1);
  });

  it("reads constructor header getters only once", () => {
    let reads = 0;
    const recorder = new ReplayRecorder({
      ...header,
      get seats() {
        return reads++ === 0 ? [1, 2, 3, 4] : [];
      },
    });
    expect(reads).toBe(1);
    expect(recorder.finish(0, h).header.seats).toEqual([1, 2, 3, 4]);
  });
});
