import { MATCH_TICKS } from "../core/clock";
import { validateReplayHeader } from "./replay";
import {
  MAX_REPLAY_BYTES,
  MAX_REPLAY_EVENTS,
  parseReplayV2,
  ReplayV2Timeline,
  type ReplayEventV2,
  type ReplayHeaderV2,
  type ReplayV2,
} from "./replay-v2";

type InitialHeader = Omit<ReplayHeaderV2, "finalTick" | "finalHash">;
/** Collect the actual event order; no rendering or device sampling belongs here. */
export class ReplayV2Recorder {
  private readonly header: InitialHeader;
  private readonly events: ReplayEventV2[] = [];
  private readonly timeline: ReplayV2Timeline;
  private finished = false;
  private copying = false;
  private bytes: number;
  constructor(
    header: InitialHeader,
    private readonly byteLimit = MAX_REPLAY_BYTES,
  ) {
    if (
      !Number.isSafeInteger(byteLimit) ||
      byteLimit < 1 ||
      byteLimit > MAX_REPLAY_BYTES
    )
      throw new RangeError("Invalid replay size limit");
    const snapshot = structuredClone(header);
    validateReplayHeader(
      { ...snapshot, finalTick: 0, finalHash: snapshot.initialHash },
      snapshot,
      2,
    );
    // Reserve the largest legal decimal tick so a successful append can
    // always be serialized without exceeding the import byte limit.
    this.bytes = new TextEncoder().encode(
      JSON.stringify({
        header: {
          ...snapshot,
          finalTick: 100_000_000,
          finalHash: snapshot.initialHash,
        },
        events: [],
      }),
    ).byteLength;
    if (this.bytes > this.byteLimit)
      throw new Error("Replay exceeds the import size limit");
    this.header = snapshot;
    this.timeline = new ReplayV2Timeline(
      snapshot.initialHash,
      snapshot.mode === "competitive" ? MATCH_TICKS : 100_000_000,
      snapshot.mode,
      snapshot.initialPhase,
      snapshot.purpose,
    );
  }
  append(event: ReplayEventV2): void {
    this.assertOpen();
    if (this.events.length >= MAX_REPLAY_EVENTS)
      throw new Error("Replay has too many events");
    this.copying = true;
    let snapshot: ReplayEventV2;
    try {
      snapshot = structuredClone(event);
    } finally {
      this.copying = false;
    }
    const end: ReplayEventV2 = {
      type: "end",
      tick: snapshot.tick,
      outcome:
        this.header.mode === "competitive" ? "abandoned" : "practice-exit",
    };
    // An accepted prefix must leave room to represent a subsequent recovery
    // pause or an explicit session end at this boundary.
    const suffix: ReplayEventV2[] =
      snapshot.type === "command"
        ? [
            { type: "attempt", tick: snapshot.tick, outcome: "interrupted" },
            { type: "pause", tick: snapshot.tick },
            end,
          ]
        : snapshot.type === "attempt" && snapshot.outcome === "interrupted"
          ? [{ type: "pause", tick: snapshot.tick }, end]
          : snapshot.type === "pause" || snapshot.type === "reconnect"
            ? [
                this.header.mode === "competitive" &&
                snapshot.tick === MATCH_TICKS
                  ? { type: "resume", tick: snapshot.tick }
                  : end,
              ]
            : snapshot.type === "start" ||
                snapshot.type === "checkpoint" ||
                snapshot.type === "resume"
              ? this.header.mode === "competitive" &&
                snapshot.tick === MATCH_TICKS
                ? []
                : [end]
              : snapshot.type === "attempt" && snapshot.outcome === "completed"
                ? this.header.mode === "competitive" &&
                  snapshot.tick + 1 === MATCH_TICKS
                  ? [
                      { type: "pause", tick: MATCH_TICKS },
                      { type: "resume", tick: MATCH_TICKS },
                    ]
                  : [{ ...end, tick: snapshot.tick + 1 }]
                : [];
    if (this.events.length + 1 + suffix.length > MAX_REPLAY_EVENTS)
      throw new Error("Replay has too many events");
    this.timeline.validateNext(snapshot, ...suffix);
    const encoder = new TextEncoder();
    const eventBytes =
      encoder.encode(JSON.stringify(snapshot)).byteLength +
      Number(this.events.length > 0);
    const suffixBytes = suffix.reduce(
      (sum, event) =>
        sum + 1 + encoder.encode(JSON.stringify(event)).byteLength,
      0,
    );
    if (this.bytes + eventBytes + suffixBytes > this.byteLimit)
      throw new Error("Replay exceeds the import size limit");
    this.timeline.append(snapshot);
    this.bytes += eventBytes;
    this.events.push(snapshot);
  }
  finish(finalTick: number, finalHash: string): ReplayV2 {
    this.assertOpen();
    if (
      !Number.isSafeInteger(finalTick) ||
      finalTick < 0 ||
      typeof finalHash !== "string" ||
      !/^[a-f0-9]{64}$/.test(finalHash)
    )
      throw new Error("Invalid replay final state");
    if (finalTick !== this.timeline.tick)
      throw new Error("Replay final tick does not match recorded attempts");
    this.copying = true;
    let result: ReplayV2;
    try {
      result = parseReplayV2(
        JSON.stringify({
          header: { ...this.header, finalTick, finalHash },
          events: this.events,
        }),
        this.header,
      );
    } finally {
      this.copying = false;
    }
    this.finished = true;
    return result;
  }
  private assertOpen(): void {
    if (this.copying) throw new Error("Replay recorder is not reentrant");
    if (this.finished) throw new Error("Replay recorder is already finished");
  }
}
