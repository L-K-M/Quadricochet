import type { InputCommand } from "./commands";
import { exceedsUtf8Limit } from "./utf8-limit";
import { MATCH_TICKS } from "../core/clock";
import {
  validateReplayHeader,
  type ReplayHeader,
  type ReplayIdentity,
} from "./replay";

export type ReplayHeaderV2 = Omit<ReplayHeader, "format"> & {
  format: 2;
  purpose: "session" | "diagnostic";
  initialPhase: "ready" | "running";
  practiceSeat: 1 | 2 | 3 | 4 | null;
  /** Present only for recordings made with experimental service hardware. */
  experimentalService?: true;
  /** Present only for diagnostic recordings with experimental overflow. */
  experimentalOverflow?: true;
  /** Present only for diagnostic recordings of the experimental feeder curb. */
  experimentalFeederCurb?: true;
  /** Present only for diagnostic recordings of the experimental outlane. */
  experimentalOutlane?: true;
};
export type ReplayEventV2 =
  | { type: "checkpoint"; tick: number; hash: string }
  | { type: "start"; tick: number }
  | ({ type: "command" } & InputCommand)
  | { type: "pause" | "reconnect" | "resume"; tick: number }
  | { type: "attempt"; tick: number; outcome: "completed" | "interrupted" }
  | { type: "end"; tick: number; outcome: "abandoned" | "practice-exit" };
export interface ReplayV2 {
  header: ReplayHeaderV2;
  events: ReplayEventV2[];
}
export const MAX_REPLAY_BYTES = 64 * 1024 * 1024;
export const MAX_REPLAY_EVENTS = 2_000_000;
export const MAX_REPLAY_BOUNDARY_EVENTS = 128;
const exact = (value: unknown, keys: string[]): boolean =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
const hash = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

/** Shared incremental timeline validation; an unsuccessful append changes no state. */
export class ReplayV2Timeline {
  private tickValue = 0;
  get tick(): number {
    return this.tickValue;
  }
  private sequence = -1;
  private paused = false;
  private needPause = false;
  private activity = false;
  private unattemptedCommands = false;
  private checkpointTick = -1;
  private boundaryEvents = 0;
  private terminalMarkers = false;
  private terminalPauseSeen = false;
  private unfinishedAttempt = false;
  private ended = false;
  private endOutcome: "abandoned" | "practice-exit" | null = null;
  private started: boolean;
  private terminalCheckpoint: string | null = null;
  constructor(
    private readonly initialHash: string,
    private readonly maxTick: number,
    private readonly mode: "practice" | "competitive",
    private readonly initialPhase: "ready" | "running",
    private readonly purpose: "session" | "diagnostic",
  ) {
    this.started = initialPhase === "running";
  }
  /** Check a prospective event without changing the accepted timeline. */
  validateNext(...events: ReplayEventV2[]): void {
    const trial = Object.assign(
      new ReplayV2Timeline(
        this.initialHash,
        this.maxTick,
        this.mode,
        this.initialPhase,
        this.purpose,
      ),
      this,
    );
    for (const event of events) trial.append(event);
  }
  append(event: ReplayEventV2): void {
    const tick = this.tick;
    if (this.ended) throw new Error("Replay already ended");
    if (
      typeof event !== "object" ||
      event === null ||
      !Number.isSafeInteger(event.tick) ||
      event.tick !== tick
    )
      throw new Error("Invalid replay event tick");
    if (this.boundaryEvents >= MAX_REPLAY_BOUNDARY_EVENTS)
      throw new Error("Replay has too many events at one tick");
    if (this.needPause && event.type !== "pause")
      throw new Error("Interrupted attempt must be followed by pause");
    if (event.type === "checkpoint") {
      if (
        !exact(event, ["type", "tick", "hash"]) ||
        this.activity ||
        this.paused ||
        this.checkpointTick === tick ||
        !hash(event.hash) ||
        (tick === 0 && event.hash !== this.initialHash)
      )
        throw new Error("Invalid replay checkpoint");
      this.checkpointTick = tick;
      if (tick === this.maxTick) this.terminalCheckpoint = event.hash;
    } else if (event.type === "start") {
      if (
        !exact(event, ["type", "tick"]) ||
        tick !== 0 ||
        this.started ||
        this.paused ||
        this.activity
      )
        throw new Error("Invalid replay start");
      this.started = true;
      this.activity = true;
      if (tick === this.maxTick) this.terminalMarkers = true;
    } else if (event.type === "command") {
      if (
        !exact(event, [
          "type",
          "tick",
          "sequence",
          "player",
          "action",
          "pressed",
        ]) ||
        this.paused ||
        !this.started ||
        tick > this.maxTick ||
        (this.mode === "competitive" && tick >= MATCH_TICKS) ||
        !Number.isSafeInteger(event.sequence) ||
        event.sequence <= this.sequence ||
        ![1, 2, 3, 4].includes(event.player) ||
        !["left", "right", "launch"].includes(event.action) ||
        typeof event.pressed !== "boolean"
      )
        throw new Error("Invalid replay command");
      this.sequence = event.sequence;
      if (tick === this.maxTick) this.terminalMarkers = true;
      this.activity = true;
      this.unattemptedCommands = true;
    } else if (event.type === "pause") {
      if (
        !exact(event, ["type", "tick"]) ||
        this.paused ||
        !this.started ||
        (this.mode === "competitive" &&
          tick === MATCH_TICKS &&
          this.terminalPauseSeen) ||
        (this.unattemptedCommands && !this.needPause)
      )
        throw new Error("Invalid replay pause");
      this.paused = true;
      if (this.mode === "competitive" && tick === MATCH_TICKS)
        this.terminalPauseSeen = true;
      if (tick === this.maxTick) this.terminalMarkers = true;
      this.needPause = false;
      this.activity = true;
    } else if (event.type === "reconnect" || event.type === "resume") {
      if (!exact(event, ["type", "tick"]) || !this.paused)
        throw new Error("Invalid replay marker");
      if (event.type === "resume") this.paused = false;
    } else if (event.type === "attempt") {
      if (
        !exact(event, ["type", "tick", "outcome"]) ||
        this.paused ||
        !this.started ||
        (event.outcome === "completed" && tick >= this.maxTick) ||
        (this.mode === "competitive" && tick >= MATCH_TICKS) ||
        !["completed", "interrupted"].includes(event.outcome)
      )
        throw new Error("Invalid replay attempt");
      if (event.outcome === "interrupted") {
        this.needPause = true;
        this.unfinishedAttempt = true;
        if (tick === this.maxTick) this.terminalMarkers = true;
        this.activity = true;
        this.unattemptedCommands = false;
      } else {
        this.tickValue++;
        this.unfinishedAttempt = false;
        this.activity = false;
        this.unattemptedCommands = false;
        this.boundaryEvents = -1;
      }
    } else if (event.type === "end") {
      if (
        !exact(event, ["type", "tick", "outcome"]) ||
        this.unattemptedCommands ||
        (event.outcome === "abandoned" && this.mode !== "competitive") ||
        (event.outcome === "abandoned" && tick >= MATCH_TICKS) ||
        (event.outcome === "practice-exit" && this.mode !== "practice") ||
        !["abandoned", "practice-exit"].includes(event.outcome)
      )
        throw new Error("Invalid replay end");
      this.ended = true;
      this.endOutcome = event.outcome;
      if (tick === this.maxTick) this.terminalMarkers = true;
    } else throw new Error("Invalid replay event");
    this.boundaryEvents++;
  }
  finish(finalHash: string): void {
    if (
      this.tick !== this.maxTick ||
      this.needPause ||
      this.unattemptedCommands ||
      ((this.paused || this.unfinishedAttempt) && !this.ended)
    )
      throw new Error("Incomplete replay timeline");
    if (
      this.purpose === "session" &&
      ((this.mode === "competitive" &&
        this.maxTick < MATCH_TICKS &&
        this.endOutcome !== "abandoned") ||
        (this.mode === "practice" && this.endOutcome !== "practice-exit"))
    )
      throw new Error("Session replay has no valid ending");
    if (
      this.maxTick === 0 &&
      !this.terminalMarkers &&
      this.initialHash !== finalHash
    )
      throw new Error("Invalid zero-tick replay hash");
    if (
      this.terminalCheckpoint &&
      !this.terminalMarkers &&
      this.terminalCheckpoint !== finalHash
    )
      throw new Error("Invalid terminal checkpoint");
  }
}

/** Version 2 preserves the order of inputs, attempted ticks and pause markers. */
export function parseReplayV2(
  json: string,
  expected: ReplayIdentity,
): ReplayV2 {
  const maxBytes = MAX_REPLAY_BYTES;
  if (
    json.length > maxBytes ||
    (json.length > Math.floor(maxBytes / 3) && exceedsUtf8Limit(json, maxBytes))
  )
    throw new Error("Replay exceeds the import size limit");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("Replay is not valid JSON");
  }
  if (!exact(value, ["header", "events"])) throw new Error("Invalid replay");
  const candidate = value as ReplayV2;
  if (
    !candidate.header ||
    candidate.header.format !== 2 ||
    !Array.isArray(candidate.events)
  )
    throw new Error("Invalid replay header or events");
  if (candidate.events.length > MAX_REPLAY_EVENTS)
    throw new Error("Replay has too many events");
  validateReplayHeader(candidate.header, expected, 2);
  const timeline = new ReplayV2Timeline(
    candidate.header.initialHash,
    candidate.header.finalTick,
    candidate.header.mode,
    candidate.header.initialPhase,
    candidate.header.purpose,
  );
  for (const event of candidate.events) timeline.append(event);
  timeline.finish(candidate.header.finalHash);
  return candidate;
}
