import type { InputCommand } from "./commands";
import { MATCH_TICKS } from "../core/clock";
export interface ReplayHeader {
  format: 1;
  appVersion: string;
  build: string;
  engine: string;
  tableHash: string;
  rulesHash: string;
  assetHash: string;
  seed: number;
  prngVersion: number;
  mode: "practice" | "competitive";
  baseCount: number;
  microsteps: number;
  tickRate: 240;
  inputVersion: number;
  seats: number[];
  rotation: number;
  initialHash: string;
  finalTick: number;
  finalHash: string;
}
export interface Replay {
  header: ReplayHeader;
  commands: InputCommand[];
  checkpoints: { tick: number; hash: string }[];
  markers: { tick: number; kind: "pause" | "reconnect" | "resume" }[];
}
const hash = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const integer = (value: unknown, min: number, max: number): value is number =>
  Number.isSafeInteger(value) &&
  (value as number) >= min &&
  (value as number) <= max;
const exactKeys = (value: unknown, keys: readonly string[]): boolean =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
export type ReplayIdentity = Pick<
  ReplayHeader,
  | "appVersion"
  | "build"
  | "engine"
  | "tableHash"
  | "rulesHash"
  | "assetHash"
  | "inputVersion"
  | "prngVersion"
  | "microsteps"
>;
/** Validate the shared header before inspecting or serializing its contents. */
export function validateReplayHeader(
  value: unknown,
  expected: ReplayIdentity,
  format: 1 | 2,
): void {
  const h = value as Omit<ReplayHeader, "format"> & { format: number };
  if (
    !exactKeys(h, [
      "format",
      "appVersion",
      "build",
      "engine",
      "tableHash",
      "rulesHash",
      "assetHash",
      "seed",
      "prngVersion",
      "mode",
      "baseCount",
      "microsteps",
      "tickRate",
      "inputVersion",
      "seats",
      "rotation",
      "initialHash",
      "finalTick",
      "finalHash",
      ...(format === 2 ? ["purpose", "initialPhase", "practiceSeat"] : []),
      ...(format === 2 &&
      typeof h === "object" &&
      h !== null &&
      Object.hasOwn(h, "experimentalService")
        ? ["experimentalService"]
        : []),
      ...(format === 2 &&
      typeof h === "object" &&
      h !== null &&
      Object.hasOwn(h, "experimentalOverflow")
        ? ["experimentalOverflow"]
        : []),
      ...(format === 2 &&
      typeof h === "object" &&
      h !== null &&
      Object.hasOwn(h, "experimentalFeederCurb")
        ? ["experimentalFeederCurb"]
        : []),
      ...(format === 2 &&
      typeof h === "object" &&
      h !== null &&
      Object.hasOwn(h, "experimentalOutlane")
        ? ["experimentalOutlane"]
        : []),
    ]) ||
    h.format !== format ||
    (format === 2 &&
      Object.hasOwn(h, "experimentalService") &&
      ((h as unknown as { experimentalService: unknown })
        .experimentalService !== true ||
        (h as unknown as { purpose: unknown }).purpose !== "diagnostic")) ||
    (format === 2 &&
      Object.hasOwn(h, "experimentalOverflow") &&
      ((h as unknown as { experimentalOverflow: unknown })
        .experimentalOverflow !== true ||
        (h as unknown as { experimentalService: unknown })
          .experimentalService !== true ||
        (h as unknown as { purpose: unknown }).purpose !== "diagnostic")) ||
    (format === 2 &&
      Object.hasOwn(h, "experimentalFeederCurb") &&
      ((h as unknown as { experimentalFeederCurb: unknown })
        .experimentalFeederCurb !== true ||
        (h as unknown as { purpose: unknown }).purpose !== "diagnostic")) ||
    (format === 2 &&
      Object.hasOwn(h, "experimentalOutlane") &&
      ((h as unknown as { experimentalOutlane: unknown })
        .experimentalOutlane !== true ||
        (h as unknown as { purpose: unknown }).purpose !== "diagnostic")) ||
    (format === 2 &&
      (!["session", "diagnostic"].includes(
        (h as unknown as { purpose: string }).purpose,
      ) ||
        !["ready", "running"].includes(
          (h as unknown as { initialPhase: string }).initialPhase,
        ))) ||
    (format === 2 &&
      ((h.mode === "competitive" &&
        (h as unknown as { practiceSeat: unknown }).practiceSeat !== null) ||
        (h.mode === "practice" &&
          !integer(
            (h as unknown as { practiceSeat: unknown }).practiceSeat,
            1,
            4,
          )))) ||
    h.tickRate !== 240 ||
    typeof h.appVersion !== "string" ||
    !h.appVersion ||
    typeof h.build !== "string" ||
    !h.build ||
    typeof h.engine !== "string" ||
    !h.engine ||
    !hash(h.tableHash) ||
    !hash(h.rulesHash) ||
    !hash(h.assetHash) ||
    !hash(h.initialHash) ||
    !hash(h.finalHash) ||
    !integer(h.seed, 0, 0xffffffff) ||
    !integer(h.prngVersion, 1, 0xffff) ||
    !integer(h.inputVersion, 1, 0xffff) ||
    !integer(h.microsteps, 2, 64) ||
    !integer(h.finalTick, 0, 100000000) ||
    (h.mode === "competitive" && h.finalTick > MATCH_TICKS) ||
    (format === 1 && h.finalTick === 0 && h.initialHash !== h.finalHash) ||
    !integer(h.rotation, 0, 3) ||
    !integer(h.baseCount, 1, 4) ||
    !["practice", "competitive"].includes(h.mode) ||
    (h.mode === "competitive" && h.baseCount !== 4) ||
    !Array.isArray(h.seats) ||
    h.seats.length !== 4 ||
    new Set(h.seats).size !== 4 ||
    !h.seats.every((s) => integer(s, 1, 4))
  )
    throw new Error("Invalid replay header");
  for (const key of [
    "appVersion",
    "build",
    "engine",
    "tableHash",
    "rulesHash",
    "assetHash",
    "inputVersion",
    "prngVersion",
    "microsteps",
  ] as const)
    if (h[key] !== expected[key]) throw new Error(`Incompatible replay ${key}`);
}
/** Parse an untrusted replay and reject incompatible build/config identities. */
export function parseReplay(json: string, expected: ReplayIdentity): Replay {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("Replay is not valid JSON");
  }
  if (!exactKeys(value, ["header", "commands", "checkpoints", "markers"]))
    throw new Error("Invalid replay");
  const replay = value as Replay,
    h = replay.header;
  validateReplayHeader(h, expected, 1);
  if (
    !Array.isArray(replay.commands) ||
    !Array.isArray(replay.checkpoints) ||
    !Array.isArray(replay.markers)
  )
    throw new Error("Invalid replay body");
  let lastTick = -1,
    lastSequence = -1;
  for (const command of replay.commands) {
    if (
      !exactKeys(command, [
        "tick",
        "sequence",
        "player",
        "action",
        "pressed",
      ]) ||
      !integer(command.tick, 0, h.finalTick - 1) ||
      !integer(command.sequence, 0, Number.MAX_SAFE_INTEGER) ||
      !integer(command.player, 1, 4) ||
      !["left", "right", "launch"].includes(command.action) ||
      typeof command.pressed !== "boolean" ||
      command.tick < lastTick ||
      command.sequence <= lastSequence
    )
      throw new Error("Invalid replay command order");
    lastTick = command.tick;
    lastSequence = command.sequence;
  }
  lastTick = -1;
  for (const checkpoint of replay.checkpoints) {
    if (
      !exactKeys(checkpoint, ["tick", "hash"]) ||
      !integer(checkpoint.tick, 0, h.finalTick) ||
      checkpoint.tick <= lastTick ||
      !hash(checkpoint.hash) ||
      (checkpoint.tick === 0 && checkpoint.hash !== h.initialHash) ||
      (checkpoint.tick === h.finalTick && checkpoint.hash !== h.finalHash)
    )
      throw new Error("Invalid replay checkpoint");
    lastTick = checkpoint.tick;
  }
  lastTick = -1;
  let pausedAt: number | null = null;
  for (const marker of replay.markers) {
    if (
      !exactKeys(marker, ["tick", "kind"]) ||
      !integer(marker.tick, 0, h.finalTick - 1) ||
      marker.tick < lastTick ||
      !["pause", "reconnect", "resume"].includes(marker.kind) ||
      (marker.kind === "pause" && pausedAt !== null) ||
      (marker.kind !== "pause" && pausedAt !== marker.tick)
    )
      throw new Error("Invalid replay marker");
    if (marker.kind === "pause") pausedAt = marker.tick;
    if (marker.kind === "resume") pausedAt = null;
    lastTick = marker.tick;
  }
  if (pausedAt !== null) throw new Error("Replay ends while paused");
  return replay;
}
