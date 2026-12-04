import { TICKS_PER_SECOND } from "./clock";
import type { Attribution, PlayerId } from "./scoring";
interface ServeBase {
  readonly ballId: string;
  readonly seat: PlayerId;
  readonly readyTick: number;
}
export type Serve = ServeBase &
  (
    | { readonly reason: "opening" | "normal-drain-return" }
    | { readonly reason: "new-multiball"; readonly controller: PlayerId | null }
    | { readonly reason: "recovery"; readonly attribution: Attribution }
  );
/** Provisional until physical lane-clear fixtures establish the minimum. */
export const MIN_COMPRESSION = 0.65;
function copyServe(serve: Serve): Serve {
  const base = {
    ballId: serve.ballId,
    seat: serve.seat,
    readyTick: serve.readyTick,
  };
  if (serve.reason === "recovery")
    return {
      ...base,
      reason: "recovery",
      attribution: {
        controller: serve.attribution.controller,
        attackEligible: serve.attribution.attackEligible,
      },
    };
  if (serve.reason === "new-multiball")
    return { ...base, reason: "new-multiball", controller: serve.controller };
  return { ...base, reason: serve.reason };
}
interface Occupant {
  serve: Serve;
  loadedAt: number;
  chargeStart: number | null;
  launching: boolean;
  staged: number;
  chargeBase: number;
  manualPending: boolean;
}
/** One visible shooter occupant per seat; physics caller owns the actual plunger. */
export class ShooterQueues {
  private readonly queues: Serve[][] = [[], [], [], []];
  private readonly occupants: (Occupant | null)[] = [null, null, null, null];
  private readonly reservations: (string | null)[] = [null, null, null, null];
  private readonly order = new Map<string, number>();
  private nextOrder = 0;
  replayState() {
    return {
      queues: this.queues.map((queue) => queue.map(copyServe)),
      reservations: [...this.reservations],
      order: [...this.order].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      nextOrder: this.nextOrder,
      occupants: this.occupants.map((occupant) =>
        occupant ? { ...occupant, serve: copyServe(occupant.serve) } : null,
      ),
    };
  }
  /** Preserve queue order, pins and occupants across a failed recovery. */
  recoveryCheckpoint(): () => void {
    const queues = this.queues.map((queue) => queue.map(copyServe));
    const occupants = this.occupants.map((occupant) =>
      occupant ? { ...occupant, serve: copyServe(occupant.serve) } : null,
    );
    const reservations = [...this.reservations],
      order = [...this.order],
      nextOrder = this.nextOrder;
    let restored = false;
    return () => {
      if (restored) throw new Error("Shooter checkpoint already restored");
      restored = true;
      for (let i = 0; i < this.queues.length; i++)
        this.queues[i].splice(
          0,
          this.queues[i].length,
          ...queues[i].map(copyServe),
        );
      this.occupants.splice(
        0,
        this.occupants.length,
        ...occupants.map((occupant) =>
          occupant ? { ...occupant, serve: copyServe(occupant.serve) } : null,
        ),
      );
      this.reservations.splice(0, this.reservations.length, ...reservations);
      this.order.clear();
      for (const [id, sequence] of order) this.order.set(id, sequence);
      this.nextOrder = nextOrder;
    };
  }
  enqueue(serve: Serve): void {
    if (!Number.isSafeInteger(serve.readyTick) || serve.readyTick < 0)
      throw new RangeError("Invalid ready tick");
    if (
      this.queues.some((q) => q.some((s) => s.ballId === serve.ballId)) ||
      this.occupants.some((o) => o?.serve.ballId === serve.ballId)
    )
      throw new Error("Ball already queued");
    const queue = this.queues[serve.seat - 1];
    if (!this.order.has(serve.ballId))
      this.order.set(serve.ballId, this.nextOrder++);
    queue.push(copyServe(serve));
    this.sortQueue(serve.seat);
  }
  private sortQueue(seat: PlayerId): void {
    const pinned = this.reservations[seat - 1];
    this.queues[seat - 1].sort((a, b) =>
      a.ballId === pinned
        ? -1
        : b.ballId === pinned
          ? 1
          : a.readyTick - b.readyTick ||
            this.order.get(a.ballId)! - this.order.get(b.ballId)!,
    );
  }
  /** Pin the current head while its physical feed or service transfer runs. */
  reserveHead(seat: PlayerId, ballId: string): void {
    const index = seat - 1;
    if (
      this.reservations[index] ||
      this.occupants[index] ||
      this.queues[index][0]?.ballId !== ballId
    )
      throw new Error("Shooter queue head cannot be reserved");
    this.reservations[index] = ballId;
  }
  releaseHead(seat: PlayerId, ballId: string): boolean {
    const index = seat - 1;
    if (this.reservations[index] !== ballId) return false;
    this.reservations[index] = null;
    this.sortQueue(seat);
    return true;
  }
  next(seat: PlayerId): Serve | null {
    const serve = this.queues[seat - 1][0];
    return serve ? copyServe(serve) : null;
  }
  queued(seat: PlayerId): readonly Serve[] {
    return this.queues[seat - 1].map(copyServe);
  }
  /** Compare queued or occupied tokens' original ready-time/FIFO priority. */
  compareQueued(a: string, b: string): number | null {
    const find = (id: string) =>
      this.queues.flat().find((serve) => serve.ballId === id) ??
      this.occupants.find((occupant) => occupant?.serve.ballId === id)?.serve;
    const first = find(a);
    const second = find(b);
    if (!first || !second) return null;
    return (
      first.readyTick - second.readyTick ||
      this.order.get(a)! - this.order.get(b)!
    );
  }
  /** A new recovery at this tick follows existing equal-tick queue entries. */
  compareProspective(readyTick: number, existingId: string): number | null {
    if (!Number.isSafeInteger(readyTick) || readyTick < 0)
      throw new RangeError("Invalid prospective ready tick");
    const existing =
      this.queues.flat().find((serve) => serve.ballId === existingId) ??
      this.occupants.find((occupant) => occupant?.serve.ballId === existingId)
        ?.serve;
    return existing ? readyTick - existing.readyTick || 1 : null;
  }
  reservedHead(seat: PlayerId): string | null {
    return this.reservations[seat - 1];
  }
  /** Move a still-queued recovery without changing its identity or attribution. */
  moveRecovery(ballId: string, destination: PlayerId): boolean {
    if (![1, 2, 3, 4].includes(destination))
      throw new RangeError("Invalid recovery destination");
    const source = this.queues.find((queue) =>
      queue.some((serve) => serve.ballId === ballId),
    );
    const index = source?.findIndex((serve) => serve.ballId === ballId) ?? -1;
    if (!source || index < 0 || source[index].reason !== "recovery")
      return false;
    if (source === this.queues[destination - 1]) return true;
    if (this.reservations.some((id) => id === ballId)) return false;
    const [serve] = source.splice(index, 1);
    const target = this.queues[destination - 1];
    target.push(copyServe({ ...serve, seat: destination }));
    this.sortQueue(destination);
    return true;
  }
  /** Replace a queued serve after recovery without losing its FIFO sequence. */
  replaceQueuedRecovery(
    ballId: string,
    destination: PlayerId,
    readyTick: number,
    attribution: Attribution,
  ): boolean {
    if (
      ![1, 2, 3, 4].includes(destination) ||
      !Number.isSafeInteger(readyTick) ||
      readyTick < 0
    )
      throw new RangeError("Invalid recovery replacement");
    const sourceIndex = this.queues.findIndex((queue) =>
      queue.some((serve) => serve.ballId === ballId),
    );
    if (sourceIndex < 0) return false;
    const source = this.queues[sourceIndex];
    const index = source.findIndex((serve) => serve.ballId === ballId);
    const replacement = copyServe({
      ballId,
      seat: destination,
      readyTick,
      reason: "recovery",
      attribution,
    });
    if (this.reservations[sourceIndex] === ballId)
      this.reservations[sourceIndex] = null;
    if (sourceIndex === destination - 1) source[index] = replacement;
    else {
      source.splice(index, 1);
      this.queues[destination - 1].push(replacement);
      this.sortQueue((sourceIndex + 1) as PlayerId);
    }
    this.sortQueue(destination);
    return true;
  }
  occupant(seat: PlayerId): Serve | null {
    const serve = this.occupants[seat - 1]?.serve;
    return serve ? copyServe(serve) : null;
  }
  isLaunching(seat: PlayerId): boolean {
    return !!this.occupants[seat - 1]?.launching;
  }
  load(
    seat: PlayerId,
    tick: number,
    clear: boolean,
    expectedBallId?: string,
  ): Serve | null {
    const index = seat - 1,
      queue = this.queues[index];
    if (
      !clear ||
      this.occupants[index] ||
      !queue.length ||
      (this.reservations[index] !== null &&
        this.reservations[index] !== expectedBallId) ||
      (expectedBallId !== undefined && queue[0].ballId !== expectedBallId) ||
      queue[0].readyTick > tick
    )
      return null;
    const serve = queue.shift()!;
    this.reservations[index] = null;
    this.occupants[index] = {
      serve,
      loadedAt: tick,
      chargeStart: null,
      launching: false,
      staged: MIN_COMPRESSION,
      chargeBase: MIN_COMPRESSION,
      manualPending: false,
    };
    return copyServe(serve);
  }
  /** Whether pressing launch now would start pulling the plunger. */
  acceptsCharge(seat: PlayerId): boolean {
    const occupant = this.occupants[seat - 1];
    return (
      !!occupant &&
      occupant.serve.reason !== "opening" &&
      !occupant.launching &&
      !occupant.manualPending &&
      occupant.chargeStart === null
    );
  }
  charge(seat: PlayerId, tick: number): void {
    const occupant = this.occupants[seat - 1];
    if (
      occupant &&
      occupant.serve.reason !== "opening" &&
      !occupant.launching &&
      !occupant.manualPending &&
      occupant.chargeStart === null
    ) {
      occupant.chargeStart = tick;
      occupant.chargeBase = occupant.staged;
    }
  }
  finishCharge(seat: PlayerId): boolean {
    const occupant = this.occupants[seat - 1];
    if (!occupant || occupant.launching || occupant.chargeStart === null)
      return false;
    occupant.chargeStart = null;
    occupant.manualPending = true;
    return true;
  }
  /** Current physical plunger setting while the player is holding launch. */
  chargingCompression(seat: PlayerId, tick: number): number | null {
    const occupant = this.occupants[seat - 1];
    if (!occupant || occupant.launching || occupant.chargeStart === null)
      return null;
    return Math.min(
      1,
      occupant.chargeBase +
        (1 - MIN_COMPRESSION) *
          Math.min(
            1,
            Math.max(0, (tick - occupant.chargeStart) / TICKS_PER_SECOND),
          ),
    );
  }
  release(
    seat: PlayerId,
    tick: number,
    automatic = false,
  ): { serve: Serve; compression: number } | null {
    const index = seat - 1,
      occupant = this.occupants[index];
    if (!occupant || occupant.launching) return null;
    if (
      !automatic &&
      (occupant.serve.reason === "opening" ||
        (!occupant.manualPending && occupant.chargeStart === null))
    )
      return null;
    const compression = this.chargingCompression(seat, tick) ?? occupant.staged;
    occupant.launching = true;
    return { serve: copyServe(occupant.serve), compression };
  }
  recordCompression(seat: PlayerId, compression: number): void {
    const occupant = this.occupants[seat - 1];
    if (
      !occupant ||
      occupant.launching ||
      !Number.isFinite(compression) ||
      compression < MIN_COMPRESSION ||
      compression > 1
    )
      throw new Error("Invalid staged compression");
    occupant.staged = compression;
  }
  cancelCharges(): void {
    for (let i = 0; i < this.occupants.length; i++) {
      const occupant = this.occupants[i];
      if (occupant && !occupant.launching) occupant.chargeStart = null;
    }
  }
  retry(seat: PlayerId, ballId: string, tick: number): void {
    const occupant = this.occupants[seat - 1];
    if (!occupant || !occupant.launching || occupant.serve.ballId !== ballId)
      throw new Error("Shooter retry mismatch");
    occupant.launching = false;
    occupant.chargeStart = null;
    occupant.loadedAt = tick;
    occupant.staged = MIN_COMPRESSION;
    occupant.chargeBase = MIN_COMPRESSION;
    occupant.manualPending = false;
  }
  cancel(ballId: string): boolean {
    for (let i = 0; i < this.queues.length; i++) {
      const index = this.queues[i].findIndex((s) => s.ballId === ballId);
      if (index >= 0) {
        this.queues[i].splice(index, 1);
        this.order.delete(ballId);
        if (this.reservations[i] === ballId) {
          this.reservations[i] = null;
          this.sortQueue((i + 1) as PlayerId);
        }
        return true;
      }
      if (
        this.occupants[i]?.serve.ballId === ballId &&
        !this.occupants[i]?.launching
      ) {
        this.occupants[i] = null;
        this.order.delete(ballId);
        return true;
      }
    }
    return false;
  }
  removeForRecovery(
    seat: PlayerId,
    ballId: string,
    preserveOrder = true,
  ): void {
    const occupant = this.occupants[seat - 1];
    if (!occupant || occupant.serve.ballId !== ballId)
      throw new Error("Shooter recovery mismatch");
    this.occupants[seat - 1] = null;
    if (!preserveOrder) this.order.delete(ballId);
  }
  confirmClear(seat: PlayerId, ballId: string): void {
    const occupant = this.occupants[seat - 1];
    if (!occupant || !occupant.launching || occupant.serve.ballId !== ballId)
      throw new Error("Shooter clearance mismatch");
    this.occupants[seat - 1] = null;
    this.order.delete(ballId);
  }
  autoDue(seat: PlayerId, tick: number): boolean {
    const occupant = this.occupants[seat - 1];
    return (
      !!occupant &&
      occupant.serve.reason !== "opening" &&
      !occupant.launching &&
      tick >= occupant.loadedAt + 3 * TICKS_PER_SECOND
    );
  }
}
