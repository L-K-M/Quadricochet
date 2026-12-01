import { expect, it } from "vitest";
import type { ReplayTarget } from "../src/input/replay-driver";
import { ReplayV2Recorder } from "../src/input/replay-v2-recorder";
import {
  ReplayV2Driver,
  type ReplayV2Target,
} from "../src/input/replay-v2-driver";
import { parseReplayV2, type ReplayV2 } from "../src/input/replay-v2";

const a = "a".repeat(64),
  b = "b".repeat(64);
function fixture(): ReplayV2 {
  return {
    header: {
      format: 2,
      purpose: "diagnostic",
      initialPhase: "running",
      practiceSeat: null,
      appVersion: "test",
      build: "test",
      engine: "test",
      tableHash: a,
      rulesHash: a,
      assetHash: a,
      seed: 1,
      prngVersion: 1,
      mode: "competitive",
      baseCount: 4,
      microsteps: 4,
      tickRate: 240,
      inputVersion: 1,
      seats: [1, 2, 3, 4],
      rotation: 0,
      initialHash: a,
      finalTick: 1,
      finalHash: b,
    },
    events: [
      { type: "checkpoint", tick: 0, hash: a },
      {
        type: "command",
        tick: 0,
        sequence: 0,
        player: 1,
        action: "launch",
        pressed: true,
      },
      { type: "attempt", tick: 0, outcome: "interrupted" },
      { type: "pause", tick: 0 },
      { type: "reconnect", tick: 0 },
      { type: "resume", tick: 0 },
      {
        type: "command",
        tick: 0,
        sequence: 1,
        player: 1,
        action: "launch",
        pressed: false,
      },
      { type: "attempt", tick: 0, outcome: "completed" },
      { type: "checkpoint", tick: 1, hash: b },
    ],
  };
}
it("validates the stream before constructing a replay target", () => {
  const replay = fixture();
  let called = false;
  expect(
    () =>
      new ReplayV2Driver("{}", replay.header, () => {
        called = true;
        throw new Error("factory should not run");
      }),
  ).toThrow(/replay/i);
  expect(called).toBe(false);
  const driver = new ReplayV2Driver(
    JSON.stringify(replay),
    replay.header,
    (header) => {
      called = true;
      expect(header.seed).toBe(replay.header.seed);
      // The target receives a detached header, not the driver's validation state.
      (header.seats as number[]).reverse();
      let tick = 0,
        attempts = 0;
      return {
        get tick() {
          return tick;
        },
        stateHash: () => (tick === 0 ? a : b),
        marker: () => undefined,
        applyCommand: () => undefined,
        step: () => {
          if (++attempts === 1) return false;
          tick++;
          return true;
        },
      };
    },
  );
  expect(called).toBe(true);
  expect(driver.advance()).toBe(true);
  expect(driver.done).toBe(true);
});
it("preserves commands on both sides of an interrupted tick and resumes without duplicating them", () => {
  const r = fixture(),
    events: string[] = [];
  let attempts = 0;
  const target: ReplayTarget & { tick: number } = {
    tick: 0,
    stateHash: () => (target.tick === 0 ? a : b),
    applyCommand: (c) => {
      events.push(`command:${c.pressed}`);
      return undefined;
    },
    marker: (m) => {
      events.push(m);
      return undefined;
    },
    step: () => {
      events.push("attempt");
      if (++attempts === 1) return false;
      target.tick++;
      return true;
    },
  };
  const driver = new ReplayV2Driver(JSON.stringify(r), r.header, target);
  expect(driver.advance()).toBe(true);
  expect(driver.done).toBe(true);
  expect(driver.advance()).toBe(false);
  expect(events).toEqual([
    "command:true",
    "attempt",
    "pause",
    "reconnect",
    "resume",
    "command:false",
    "attempt",
  ]);
});
it("rejects ambiguous partial attempts, invalid order and incompatible identity", () => {
  const r = fixture();
  const invalids: ReplayV2[] = [];
  const missingPause = structuredClone(r);
  missingPause.events.splice(3, 1);
  invalids.push(missingPause);
  const duplicateSequence = structuredClone(r);
  const command = duplicateSequence.events[6];
  if (command.type !== "command") throw Error();
  duplicateSequence.events[6] = { ...command, sequence: 0 };
  invalids.push(duplicateSequence);
  const extraStep = structuredClone(r);
  extraStep.events.push({ type: "attempt", tick: 1, outcome: "completed" });
  invalids.push(extraStep);
  const commandBeforePause = structuredClone(r);
  commandBeforePause.events.splice(2, 1);
  invalids.push(commandBeforePause);
  const wrongCheckpoint = structuredClone(r);
  wrongCheckpoint.events[0] = { type: "checkpoint", tick: 0, hash: b };
  invalids.push(wrongCheckpoint);
  for (const bad of invalids)
    expect(() => parseReplayV2(JSON.stringify(bad), r.header)).toThrow();
  expect(() =>
    parseReplayV2(JSON.stringify(r), { ...r.header, tableHash: b }),
  ).toThrow(/Incompatible/);
});
it("fails closed when a target completes an attempt recorded as interrupted", () => {
  const r = fixture();
  const target: ReplayTarget & { tick: number } = {
    tick: 0,
    stateHash: () => a,
    applyCommand: () => undefined,
    marker: () => undefined,
    step: () => {
      target.tick++;
      return true;
    },
  };
  const driver = new ReplayV2Driver(JSON.stringify(r), r.header, target);
  expect(() => driver.advance()).toThrow(/attempt mismatch/);
  expect(driver.done).toBe(false);
  expect(() => driver.advance()).toThrow(/failed/);
});

it("replays a pause and resume at the completed final boundary before checking the final hash", () => {
  const r = fixture();
  const pausedHash = "c".repeat(64);
  r.events = [
    { type: "attempt", tick: 0, outcome: "completed" },
    { type: "checkpoint", tick: 1, hash: pausedHash },
    { type: "pause", tick: 1 },
    { type: "reconnect", tick: 1 },
    { type: "resume", tick: 1 },
  ];
  let phase = "running";
  const seen: string[] = [];
  const target: ReplayTarget & { tick: number } = {
    tick: 0,
    stateHash: () =>
      target.tick === 0 ? a : phase === "results" ? b : pausedHash,
    applyCommand: () => undefined,
    marker: (kind) => {
      seen.push(kind);
      if (kind === "resume") phase = "results";
      return undefined;
    },
    step: () => {
      phase = "paused";
      target.tick++;
      return true;
    },
  };
  const driver = new ReplayV2Driver(JSON.stringify(r), r.header, target);
  expect(driver.advance()).toBe(true);
  expect(driver.done).toBe(true);
  expect(seen).toEqual(["pause", "reconnect", "resume"]);
});

it("limits the amount of work at a single boundary", () => {
  const r = fixture();
  r.events = [
    { type: "pause", tick: 0 },
    ...Array.from({ length: 128 }, () => ({
      type: "reconnect" as const,
      tick: 0,
    })),
    { type: "resume", tick: 0 },
    { type: "attempt", tick: 0, outcome: "completed" },
  ];
  expect(() => parseReplayV2(JSON.stringify(r), r.header)).toThrow(
    /too many events at one tick/,
  );
});

it("records detached ordered events and rejects invalid appends without corrupting the timeline", () => {
  const r = fixture();
  const { finalTick, finalHash, ...header } = r.header;
  const recorder = new ReplayV2Recorder(header);
  const checkpoint = { type: "checkpoint" as const, tick: 0, hash: a };
  recorder.append(checkpoint);
  checkpoint.hash = b;
  for (const event of r.events.slice(1, 3)) recorder.append(event);
  expect(() => recorder.append({ type: "resume", tick: 0 })).toThrow(
    /followed by pause/,
  );
  for (const event of r.events.slice(3)) recorder.append(event);
  expect(() => recorder.finish(0, finalHash)).toThrow(/final tick/);
  const result = recorder.finish(finalTick, finalHash);
  expect(result).toEqual(r);
  expect(() => recorder.append({ type: "pause", tick: 1 })).toThrow(/finished/);
});

it("rejects recorder reentrancy through a getter without advancing the timeline", () => {
  const r = fixture();
  const { finalTick: _finalTick, finalHash: _finalHash, ...header } = r.header;
  void _finalTick;
  void _finalHash;
  const recorder = new ReplayV2Recorder(header);
  const event = {
    type: "pause" as const,
    get tick() {
      recorder.append({ type: "pause", tick: 0 });
      return 0;
    },
  };
  expect(() => recorder.append(event)).toThrow(/reentrant/);
  recorder.append({ type: "attempt", tick: 0, outcome: "completed" });
  expect(recorder.finish(1, b).events).toHaveLength(1);
});

it("rejects oversized appends before committing them and counts UTF-8 bytes", () => {
  const r = fixture();
  const { finalTick: _finalTick, finalHash: _finalHash, ...header } = r.header;
  void _finalTick;
  void _finalHash;
  header.appVersion = "é";
  const base = JSON.stringify({
    header: {
      ...header,
      finalTick: 100_000_000,
      finalHash: header.initialHash,
    },
    events: [],
  });
  const attempt = {
    type: "attempt" as const,
    tick: 0,
    outcome: "completed" as const,
  };
  const limit =
    new TextEncoder().encode(base).byteLength +
    new TextEncoder().encode(JSON.stringify(attempt)).byteLength +
    1 +
    new TextEncoder().encode(
      JSON.stringify({ type: "end", tick: 1, outcome: "abandoned" }),
    ).byteLength;
  const recorder = new ReplayV2Recorder(header, limit);
  expect(() =>
    recorder.append({
      type: "command",
      tick: 0,
      sequence: 0,
      player: 1,
      action: "launch",
      pressed: true,
    }),
  ).toThrow(/size limit/);
  recorder.append(attempt);
  expect(recorder.finish(1, b).events).toEqual([attempt]);
});

it("rejects deeply nested unknown header fields without serializing them again", () => {
  const r = fixture();
  const nested = '{"x":'.repeat(10000) + "null" + "}".repeat(10000);
  const json = `{"header":{"format":2,"nested":${nested}},"events":[]}`;
  expect(() => parseReplayV2(json, r.header)).toThrow(/Invalid replay header/);
});

it("records and replays abandonment after an interrupted first tick", () => {
  const r = fixture();
  const { finalTick: _tick, finalHash: _hash, ...header } = r.header;
  void _tick;
  void _hash;
  const recorder = new ReplayV2Recorder(header);
  recorder.append({ type: "checkpoint", tick: 0, hash: a });
  recorder.append({
    type: "command",
    tick: 0,
    sequence: 0,
    player: 1,
    action: "left",
    pressed: true,
  });
  recorder.append({ type: "attempt", tick: 0, outcome: "interrupted" });
  recorder.append({ type: "pause", tick: 0 });
  recorder.append({ type: "end", tick: 0, outcome: "abandoned" });
  const replay = recorder.finish(0, b);
  let phase = "running";
  const events: string[] = [];
  const target: ReplayV2Target = {
    tick: 0,
    stateHash: () => (phase === "abandoned" ? b : a),
    applyCommand: () => {
      events.push("command");
      return undefined;
    },
    step: () => {
      events.push("attempt");
      phase = "paused";
      return false;
    },
    marker: (kind) => {
      events.push(kind);
      return undefined;
    },
    end: (kind) => {
      events.push(kind);
      phase = "abandoned";
      return undefined;
    },
  };
  const driver = new ReplayV2Driver(
    JSON.stringify(replay),
    replay.header,
    target,
  );
  expect(driver.done).toBe(true);
  expect(events).toEqual(["command", "attempt", "pause", "abandoned"]);
});

it("records practice exit while paused and rejects an end for the wrong mode", () => {
  const r = fixture();
  r.header.mode = "practice";
  r.header.practiceSeat = 1;
  r.header.baseCount = 1;
  r.header.finalTick = 0;
  r.header.finalHash = b;
  r.events = [
    { type: "pause", tick: 0 },
    { type: "end", tick: 0, outcome: "practice-exit" },
  ];
  let paused = false;
  const target: ReplayV2Target = {
    tick: 0,
    stateHash: () => (paused ? b : a),
    applyCommand: () => undefined,
    step: () => false,
    marker: (kind) => {
      if (kind === "pause") paused = true;
      return undefined;
    },
    end: () => undefined,
  };
  expect(new ReplayV2Driver(JSON.stringify(r), r.header, target).done).toBe(
    true,
  );
  r.events[1] = { type: "end", tick: 0, outcome: "abandoned" };
  expect(() => parseReplayV2(JSON.stringify(r), r.header)).toThrow(
    /Invalid replay end/,
  );
});

it("accepts exactly 128 events at one boundary and rejects one more", () => {
  const r = fixture();
  r.events = [
    { type: "pause", tick: 0 },
    ...Array.from({ length: 125 }, () => ({
      type: "reconnect" as const,
      tick: 0,
    })),
    { type: "resume", tick: 0 },
    { type: "attempt", tick: 0, outcome: "completed" },
  ];
  expect(parseReplayV2(JSON.stringify(r), r.header).events).toHaveLength(128);
  r.events.splice(1, 0, { type: "reconnect", tick: 0 });
  expect(() => parseReplayV2(JSON.stringify(r), r.header)).toThrow(
    /too many events at one tick/,
  );
});

it("latches a driver failure even if a callback swallows a reentrant playback error", () => {
  const r = fixture();
  const target: ReplayV2Target = {
    tick: 0,
    stateHash: () => a,
    applyCommand: () => {
      try {
        driver.advance();
      } catch {
        // Exercise a target that swallows the callback's failure.
      }
      return undefined;
    },
    step: () => false,
    marker: () => undefined,
  };
  const driver = new ReplayV2Driver(JSON.stringify(r), r.header, target);
  expect(() => driver.advance()).toThrow();
  expect(driver.done).toBe(false);
  expect(() => driver.advance()).toThrow(/failed/);
});

it("rejects an asynchronous v2 command callback and cannot retry the partially applied tick", () => {
  const r = fixture();
  const target: ReplayV2Target = {
    tick: 0,
    stateHash: () => a,
    applyCommand: (async () => {}) as unknown as ReplayV2Target["applyCommand"],
    step: () => false,
    marker: () => undefined,
  };
  const driver = new ReplayV2Driver(JSON.stringify(r), r.header, target);
  expect(() => driver.advance()).toThrow(/synchronous/);
  expect(() => driver.advance()).toThrow(/failed/);
});

it("reserves space for a recovery and end before accepting a near-limit command", () => {
  const r = fixture();
  const { finalTick: _tick, finalHash: _hash, ...header } = r.header;
  void _tick;
  void _hash;
  const recorder = new ReplayV2Recorder(header);
  for (let sequence = 0; sequence < 125; sequence++)
    recorder.append({
      type: "command",
      tick: 0,
      sequence,
      player: 1,
      action: "left",
      pressed: sequence % 2 === 0,
    });
  expect(() =>
    recorder.append({
      type: "command",
      tick: 0,
      sequence: 125,
      player: 1,
      action: "left",
      pressed: true,
    }),
  ).toThrow(/too many events at one tick/);
  recorder.append({ type: "attempt", tick: 0, outcome: "interrupted" });
  recorder.append({ type: "pause", tick: 0 });
  recorder.append({ type: "end", tick: 0, outcome: "abandoned" });
  expect(recorder.finish(0, b).events).toHaveLength(128);
});

it("rejects abandonment and gameplay attempts after the competitive clock expires", () => {
  const r = fixture();
  r.header.finalTick = 43200;
  r.events = Array.from({ length: 43200 }, (_, tick) => ({
    type: "attempt" as const,
    tick,
    outcome: "completed" as const,
  }));
  r.events.push({ type: "end", tick: 43200, outcome: "abandoned" });
  expect(() => parseReplayV2(JSON.stringify(r), r.header)).toThrow(
    /Invalid replay end/,
  );
  r.events.pop();
  r.events.push({
    type: "command",
    tick: 43200,
    sequence: 0,
    player: 1,
    action: "left",
    pressed: true,
  });
  expect(() => parseReplayV2(JSON.stringify(r), r.header)).toThrow(
    /Invalid replay command/,
  );
});

it("distinguishes unfinished diagnostic captures from completed session replays", () => {
  const r = fixture();
  expect(parseReplayV2(JSON.stringify(r), r.header).header.purpose).toBe(
    "diagnostic",
  );
  r.header.purpose = "session";
  expect(() => parseReplayV2(JSON.stringify(r), r.header)).toThrow(
    /no valid ending/,
  );
});

it("records abandonment before the opening countdown starts the game", () => {
  const r = fixture();
  r.header.purpose = "session";
  r.header.initialPhase = "ready";
  r.header.finalTick = 0;
  r.header.finalHash = b;
  r.events = [{ type: "end", tick: 0, outcome: "abandoned" }];
  let phase: "ready" | "abandoned" = "ready";
  const target: ReplayV2Target = {
    tick: 0,
    phase: () => phase,
    stateHash: () => (phase === "ready" ? a : b),
    applyCommand: () => undefined,
    step: () => false,
    marker: () => undefined,
    end: () => {
      phase = "abandoned";
      return undefined;
    },
  };
  expect(new ReplayV2Driver(JSON.stringify(r), r.header, target).done).toBe(
    true,
  );
});

it("dispatches the actual start before any tick and checks session phase", () => {
  const r = fixture();
  r.header.purpose = "session";
  r.header.initialPhase = "ready";
  r.header.finalTick = 0;
  r.header.finalHash = b;
  r.events = [
    { type: "start", tick: 0 },
    { type: "end", tick: 0, outcome: "abandoned" },
  ];
  let phase: "ready" | "running" | "abandoned" = "ready";
  const events: string[] = [];
  const target: ReplayV2Target = {
    tick: 0,
    phase: () => phase,
    stateHash: () => (phase === "abandoned" ? b : a),
    applyCommand: () => undefined,
    step: () => false,
    marker: () => undefined,
    start: () => {
      events.push("start");
      phase = "running";
      return undefined;
    },
    end: () => {
      events.push("end");
      phase = "abandoned";
      return undefined;
    },
  };
  expect(new ReplayV2Driver(JSON.stringify(r), r.header, target).done).toBe(
    true,
  );
  expect(events).toEqual(["start", "end"]);
  r.events = [
    {
      type: "command",
      tick: 0,
      sequence: 0,
      player: 1,
      action: "left",
      pressed: true,
    },
    { type: "end", tick: 0, outcome: "abandoned" },
  ];
  expect(() => parseReplayV2(JSON.stringify(r), r.header)).toThrow(
    /Invalid replay command/,
  );
});

it("rejects repeated terminal pause sequences after a completed match", () => {
  const r = fixture();
  r.header.purpose = "session";
  r.header.finalTick = 43200;
  r.events = Array.from({ length: 43200 }, (_, tick) => ({
    type: "attempt" as const,
    tick,
    outcome: "completed" as const,
  }));
  r.events.push(
    { type: "pause", tick: 43200 },
    { type: "resume", tick: 43200 },
    { type: "pause", tick: 43200 },
    { type: "resume", tick: 43200 },
  );
  expect(() => parseReplayV2(JSON.stringify(r), r.header)).toThrow(
    /Invalid replay pause/,
  );
});

it("preflights target capabilities and checks that start actually enters running", () => {
  const r = fixture();
  r.header.purpose = "session";
  r.header.initialPhase = "ready";
  r.header.finalTick = 0;
  r.header.finalHash = b;
  r.events = [
    { type: "start", tick: 0 },
    { type: "end", tick: 0, outcome: "abandoned" },
  ];
  let starts = 0,
    phase: "ready" | "abandoned" = "ready";
  const target: ReplayV2Target = {
    tick: 0,
    phase: () => phase,
    stateHash: () => (phase === "ready" ? a : b),
    applyCommand: () => undefined,
    step: () => false,
    marker: () => undefined,
    start: () => {
      starts++;
      return undefined;
    },
  };
  expect(() => new ReplayV2Driver(JSON.stringify(r), r.header, target)).toThrow(
    /support session end/,
  );
  expect(starts).toBe(0);
  target.end = () => {
    phase = "abandoned";
    return undefined;
  };
  expect(() => new ReplayV2Driver(JSON.stringify(r), r.header, target)).toThrow(
    /start did not enter running/,
  );
  expect(phase).toBe("ready");
});

it("rejects a non-string final hash before a getter can reenter the recorder", () => {
  const r = fixture();
  const { finalTick: _tick, finalHash: _hash, ...header } = r.header;
  void _tick;
  void _hash;
  const recorder = new ReplayV2Recorder(header);
  recorder.append({ type: "end", tick: 0, outcome: "abandoned" });
  let called = false;
  const fake = {
    toJSON() {
      called = true;
      recorder.finish(0, a);
      return b;
    },
  } as unknown as string;
  expect(() => recorder.finish(0, fake)).toThrow(/Invalid replay final state/);
  expect(called).toBe(false);
  expect(recorder.finish(0, b).header.finalHash).toBe(b);
});

it("reserves terminal recovery markers before accepting the final match tick", () => {
  const r = fixture();
  const { finalTick: _tick, finalHash: _hash, ...header } = r.header;
  void _tick;
  void _hash;
  const events = Array.from({ length: 43200 }, (_, tick) => ({
    type: "attempt" as const,
    tick,
    outcome: "completed" as const,
  }));
  const bytes = new TextEncoder().encode(
    JSON.stringify({
      header: {
        ...header,
        finalTick: 100_000_000,
        finalHash: header.initialHash,
      },
      events,
    }),
  ).byteLength;
  const recorder = new ReplayV2Recorder(header, bytes);
  for (const event of events.slice(0, -1)) recorder.append(event);
  expect(() => recorder.append(events.at(-1)!)).toThrow(/size limit/);
  recorder.append({ type: "end", tick: 43199, outcome: "abandoned" });
  expect(recorder.finish(43199, b).events.at(-1)?.type).toBe("end");
});

it("only accepts the experimental feeder curb in diagnostic headers", () => {
  const replay = fixture();
  replay.header.experimentalFeederCurb = true;
  expect(
    parseReplayV2(JSON.stringify(replay), replay.header).header
      .experimentalFeederCurb,
  ).toBe(true);
  replay.header.purpose = "session";
  expect(() => parseReplayV2(JSON.stringify(replay), replay.header)).toThrow(
    /Invalid replay header/,
  );
  replay.header.purpose = "diagnostic";
  (
    replay.header as unknown as { experimentalFeederCurb: unknown }
  ).experimentalFeederCurb = false;
  expect(() => parseReplayV2(JSON.stringify(replay), replay.header)).toThrow(
    /Invalid replay header/,
  );
});

it("only accepts the experimental outlane in diagnostic headers", () => {
  const replay = fixture();
  replay.header.experimentalOutlane = true;
  expect(
    parseReplayV2(JSON.stringify(replay), replay.header).header
      .experimentalOutlane,
  ).toBe(true);
  replay.header.purpose = "session";
  expect(() => parseReplayV2(JSON.stringify(replay), replay.header)).toThrow(
    /Invalid replay header/,
  );
  replay.header.purpose = "diagnostic";
  (
    replay.header as unknown as { experimentalOutlane: unknown }
  ).experimentalOutlane = false;
  expect(() => parseReplayV2(JSON.stringify(replay), replay.header)).toThrow(
    /Invalid replay header/,
  );
});
