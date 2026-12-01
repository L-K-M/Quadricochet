import type { PlayerId } from "../core/scoring";
import { HIT_FRACTION_SCALE } from "../core/events";
export interface JunctionRequest {
  readonly tick: number;
  readonly microstep: number;
  readonly hitFraction: number;
  readonly player: PlayerId;
  readonly ballId: string;
}
export function validateJunctionRequest(request: JunctionRequest): void {
  if (
    !Number.isSafeInteger(request.tick) ||
    request.tick < 0 ||
    !Number.isSafeInteger(request.microstep) ||
    request.microstep < 0 ||
    !Number.isSafeInteger(request.hitFraction) ||
    request.hitFraction < 0 ||
    request.hitFraction > HIT_FRACTION_SCALE ||
    !Number.isInteger(request.player) ||
    request.player < 1 ||
    request.player > 4 ||
    typeof request.ballId !== "string" ||
    !request.ballId
  )
    throw new RangeError("Invalid junction request");
}
/** Single occupancy. Allocation is a separate batch after ordinary microstep events. */
export class Junction {
  private occupantValue: JunctionRequest | null = null;
  private priority: PlayerId = 1;
  private queue: JunctionRequest[] = [];
  get occupant(): JunctionRequest | null {
    return this.occupantValue ? { ...this.occupantValue } : null;
  }
  /** The next exact-tie priority is part of deterministic replay state. */
  get tiePriority(): PlayerId {
    return this.priority;
  }
  request(request: JunctionRequest): void {
    validateJunctionRequest(request);
    if (
      this.occupantValue?.ballId === request.ballId ||
      this.queue.some((r) => r.ballId === request.ballId)
    )
      throw new Error("Ball already requested junction");
    this.queue.push({ ...request });
  }
  allocate(): JunctionRequest | null {
    if (this.occupantValue || !this.queue.length) return null;
    const rank = (player: PlayerId) => (player - this.priority + 4) % 4;
    this.queue.sort(
      (a, b) =>
        a.tick - b.tick ||
        a.microstep - b.microstep ||
        a.hitFraction - b.hitFraction ||
        rank(a.player) - rank(b.player) ||
        (a.ballId < b.ballId ? -1 : a.ballId > b.ballId ? 1 : 0),
    );
    this.occupantValue = this.queue.shift()!;
    this.priority = ((this.occupantValue.player % 4) + 1) as PlayerId;
    return { ...this.occupantValue };
  }
  exit(ballId: string): boolean {
    return this.release(ballId);
  }
  /** Release an allocated reservation after a verified exit or safe abort. */
  release(ballId: string): boolean {
    if (this.occupantValue?.ballId !== ballId) return false;
    this.occupantValue = null;
    return true;
  }
  cancel(ballId: string): boolean {
    const length = this.queue.length;
    this.queue = this.queue.filter((r) => r.ballId !== ballId);
    return this.queue.length !== length;
  }
}
