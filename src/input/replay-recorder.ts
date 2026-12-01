import type { InputCommand } from "./commands";
import { parseReplay, type Replay, type ReplayHeader } from "./replay";

type InitialHeader = Omit<ReplayHeader, "finalTick" | "finalHash">;
type Marker = Replay["markers"][number];
type Checkpoint = Replay["checkpoints"][number];

/**
 * Collect authoritative tick input. The caller supplies hashes of complete
 * simulation state; this class neither computes hashes nor samples devices.
 */
export class ReplayRecorder {
  private readonly header: InitialHeader;
  private readonly commands: InputCommand[] = [];
  private readonly checkpoints: Checkpoint[] = [];
  private readonly markers: Marker[] = [];
  private finished = false;
  private latestTick = -1;
  private latestRank = -1;
  private pausedAt: number | null = null;
  private readingCommand = false;

  constructor(header: InitialHeader) {
    const snapshot = { ...header };
    this.header = { ...snapshot, seats: [...snapshot.seats] };
    this.validate({
      ...this.header,
      finalTick: 0,
      finalHash: this.header.initialHash,
    });
  }

  recordCommand(command: InputCommand): void {
    this.assertOpen();
    this.readingCommand = true;
    let snapshot: InputCommand;
    try {
      snapshot = {
        tick: command.tick,
        sequence: command.sequence,
        player: command.player,
        action: command.action,
        pressed: command.pressed,
      };
    } finally {
      this.readingCommand = false;
    }
    const last = this.commands.at(-1);
    if (
      !Number.isSafeInteger(snapshot.tick) ||
      snapshot.tick < 0 ||
      !Number.isSafeInteger(snapshot.sequence) ||
      snapshot.sequence < 0 ||
      (last &&
        (snapshot.tick < last.tick || snapshot.sequence <= last.sequence)) ||
      ![1, 2, 3, 4].includes(snapshot.player) ||
      !["left", "right", "launch"].includes(snapshot.action) ||
      typeof snapshot.pressed !== "boolean"
    )
      throw new Error("Invalid recorded command");
    if (this.pausedAt !== null) throw new Error("Cannot record while paused");
    this.advance(snapshot.tick, 2);
    this.commands.push(snapshot);
  }

  checkpoint(tick: number, hash: string): void {
    this.assertOpen();
    const last = this.checkpoints.at(-1);
    if (
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      (last && tick <= last.tick) ||
      !/^[a-f0-9]{64}$/.test(hash)
    )
      throw new Error("Invalid recorded checkpoint");
    this.advance(tick, 0);
    this.checkpoints.push({ tick, hash });
  }

  marker(tick: number, kind: Marker["kind"]): void {
    this.assertOpen();
    const last = this.markers.at(-1);
    if (
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      (last && tick < last.tick) ||
      !["pause", "reconnect", "resume"].includes(kind) ||
      (kind === "pause" && this.pausedAt !== null) ||
      (kind !== "pause" && this.pausedAt !== tick)
    )
      throw new Error("Invalid recorded marker");
    this.advance(tick, 1);
    if (kind === "pause") this.pausedAt = tick;
    if (kind === "resume") this.pausedAt = null;
    this.markers.push({ tick, kind });
  }

  finish(finalTick: number, finalHash: string): Replay {
    this.assertOpen();
    if (this.pausedAt !== null) throw new Error("Replay ends while paused");
    if (this.commands.some((command) => command.tick >= finalTick))
      throw new Error("Recorded command is at or beyond the final tick");
    const header = { ...this.header, finalTick, finalHash };
    // Round-trip through the untrusted import validator before publishing a
    // detached snapshot. Identity compatibility is checked on later import.
    const replay = this.validate(header);
    this.finished = true;
    return replay;
  }

  private validate(header: ReplayHeader): Replay {
    return parseReplay(
      JSON.stringify({
        header,
        commands: this.commands,
        checkpoints: this.checkpoints,
        markers: this.markers,
      }),
      {
        appVersion: header.appVersion,
        build: header.build,
        engine: header.engine,
        tableHash: header.tableHash,
        rulesHash: header.rulesHash,
        assetHash: header.assetHash,
        inputVersion: header.inputVersion,
        prngVersion: header.prngVersion,
        microsteps: header.microsteps,
      },
    );
  }

  private advance(tick: number, rank: number): void {
    if (
      tick < this.latestTick ||
      (tick === this.latestTick && rank < this.latestRank)
    )
      throw new Error("Recorded events are out of order");
    this.latestTick = tick;
    this.latestRank = rank;
  }

  private assertOpen(): void {
    if (this.readingCommand)
      throw new Error("Replay recorder is not reentrant");
    if (this.finished) throw new Error("Replay recorder is already finished");
  }
}
