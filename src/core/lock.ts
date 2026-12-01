import { Inventory } from "./inventory";
import { TICKS_PER_SECOND } from "./clock";
export type LockState = "dark" | "lit" | "one-held" | "releasing" | "cooldown";
/** Logical admission controller. Physical gates and progress watchdog remain separate. */
export class LockCycle {
  private stateValue: LockState = "dark";
  private deadline = 0;
  private firstDeadline = 0;
  private pending: {
    id: string;
    ballId: string;
    second: boolean;
    reservedAt: number;
  } | null = null;
  private held: string | null = null;
  private secondHeld: string | null = null;
  private extras: string[] = [];
  private releaseStarted = 0;
  private storedReleases = new Map<string, number>();
  private extraFeeds = new Map<string, number>();
  private cooldownDeadline = 0;
  constructor(private readonly inventory: Inventory) {}
  get state(): LockState {
    return this.stateValue;
  }
  get heldBall(): string | null {
    return this.held;
  }
  replayState() {
    const ordered = (values: Map<string, number>) =>
      [...values]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([id, tick]) => ({ id, tick }));
    return {
      state: this.stateValue,
      deadline: this.deadline,
      firstDeadline: this.firstDeadline,
      pending: this.pending ? { ...this.pending } : null,
      held: this.held,
      secondHeld: this.secondHeld,
      extras: [...this.extras],
      releaseStarted: this.releaseStarted,
      storedReleases: ordered(this.storedReleases),
      extraFeeds: ordered(this.extraFeeds),
      cooldownDeadline: this.cooldownDeadline,
    };
  }
  light(tick: number): boolean {
    if (
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      tick > Number.MAX_SAFE_INTEGER - 20 * TICKS_PER_SECOND
    )
      throw new RangeError("Invalid lock tick");
    if (this.stateValue !== "dark") return false;
    this.deadline = tick + 20 * TICKS_PER_SECOND;
    this.stateValue = "lit";
    return true;
  }
  reserve(id: string, ballId: string, tick: number): boolean {
    if (!Number.isSafeInteger(tick) || tick < 0)
      throw new RangeError("Invalid lock tick");
    if (
      this.pending ||
      (this.stateValue !== "lit" && this.stateValue !== "one-held") ||
      tick < this.deadline - 20 * TICKS_PER_SECOND ||
      tick >= this.deadline ||
      (this.stateValue === "one-held" &&
        (tick < this.firstDeadline - 12 * TICKS_PER_SECOND ||
          tick >= this.firstDeadline))
    )
      return false;
    const second = this.stateValue === "one-held";
    if (!this.inventory.reserveCapture(id, ballId, second)) return false;
    this.pending = { id, ballId, second, reservedAt: tick };
    return true;
  }
  capture(id: string, ballId: string, tick: number): string[] {
    if (
      !this.pending ||
      this.pending.id !== id ||
      this.pending.ballId !== ballId ||
      this.inventory.get(ballId).state !== "capturing"
    )
      throw new Error("Capture without reservation");
    if (
      !Number.isSafeInteger(tick) ||
      tick < this.pending.reservedAt ||
      tick > Number.MAX_SAFE_INTEGER - 12 * TICKS_PER_SECOND
    )
      throw new RangeError("Invalid capture tick");
    const second = this.pending.second;
    const extras = this.inventory.commitCapture(id);
    this.pending = null;
    if (second) {
      this.secondHeld = ballId;
      this.extras = extras;
      this.releaseStarted = tick;
      this.storedReleases.clear();
      this.extraFeeds.clear();
      this.stateValue = "releasing";
    } else {
      this.held = ballId;
      this.firstDeadline = tick + 12 * TICKS_PER_SECOND;
      this.stateValue = "one-held";
    }
    return extras;
  }
  /** Record the actual start of a stored ball's physical ejector. */
  recordStoredRelease(ballId: string, tick: number): boolean {
    if (!Number.isSafeInteger(tick) || tick < this.releaseStarted)
      throw new RangeError("Invalid release tick");
    if (
      this.stateValue !== "releasing" ||
      (ballId !== this.held && ballId !== this.secondHeld)
    )
      throw new Error("Unknown stored release");
    if (this.storedReleases.has(ballId)) return false;
    if (!["ejecting", "live"].includes(this.inventory.get(ballId).state))
      throw new Error("Ball has not entered ejector");
    const previous = [...this.storedReleases.values()][0];
    if (previous !== undefined && tick - previous < TICKS_PER_SECOND / 4)
      throw new Error("Stored releases must be 250 ms apart");
    this.storedReleases.set(ballId, tick);
    return true;
  }
  /** A reservoir feed begins only after both stored releases have begun. */
  recordExtraFeed(ballId: string, tick: number): boolean {
    if (!Number.isSafeInteger(tick) || tick < this.releaseStarted)
      throw new RangeError("Invalid feed tick");
    if (this.stateValue !== "releasing" || !this.extras.includes(ballId))
      throw new Error("Unknown extra feed");
    if (this.extraFeeds.has(ballId)) return false;
    if (
      this.storedReleases.size !== 2 ||
      tick < Math.max(...this.storedReleases.values())
    )
      throw new Error("Stored releases must start first");
    if (!["shooter", "live"].includes(this.inventory.get(ballId).state))
      throw new Error("Extra has not entered a feeder");
    this.extraFeeds.set(ballId, tick);
    return true;
  }
  abort(id: string): boolean {
    if (!this.pending || this.pending.id !== id) return false;
    this.inventory.abortCapture(id);
    this.pending = null;
    return true;
  }
  /** Called after the hardware confirms the held ball has cleared its well. */
  confirmTimeoutEjection(ballId: string, tick: number): void {
    if (!Number.isSafeInteger(tick) || tick < 0)
      throw new RangeError("Invalid tick");
    if (
      this.stateValue !== "one-held" ||
      this.pending ||
      this.held !== ballId ||
      !this.timeoutDue(tick) ||
      this.inventory.get(ballId).state !== "live"
    )
      throw new Error("Unexpected ejection");
    this.held = null;
    this.cooldownDeadline = tick + 15 * TICKS_PER_SECOND;
    this.stateValue = "cooldown";
  }
  /** Called only after both locked balls and the reserved extras have entered their physical release paths. */
  completeRelease(tick: number): void {
    if (this.stateValue !== "releasing" || !this.held || !this.secondHeld)
      throw new Error("Release not in progress");
    if (
      !Number.isSafeInteger(tick) ||
      tick <
        Math.max(
          this.releaseStarted,
          ...this.storedReleases.values(),
          ...this.extraFeeds.values(),
        )
    )
      throw new RangeError("Invalid completion tick");
    if (
      this.storedReleases.size !== 2 ||
      this.extraFeeds.size !== this.extras.length
    )
      throw new Error("Release sequence is incomplete");
    if (
      ![this.held, this.secondHeld].every((id) =>
        ["ejecting", "live"].includes(this.inventory.get(id).state),
      ) ||
      !this.extras.every((id) =>
        ["shooter", "live"].includes(this.inventory.get(id).state),
      )
    )
      throw new Error("Release paths are not yet occupied");
    this.held = null;
    this.secondHeld = null;
    this.extras = [];
    this.storedReleases.clear();
    this.extraFeeds.clear();
    this.cooldownDeadline = tick + 15 * TICKS_PER_SECOND;
    this.stateValue = "cooldown";
  }
  advance(tick: number): void {
    if (this.stateValue === "lit" && !this.pending && tick >= this.deadline)
      this.stateValue = "dark";
    if (this.stateValue === "cooldown" && tick >= this.cooldownDeadline)
      this.stateValue = "dark";
  }
  /** True requests physical ejection; a pinned admission defers the request. */
  timeoutDue(tick: number): boolean {
    return (
      !this.pending &&
      this.stateValue === "one-held" &&
      (tick >= this.deadline || tick >= this.firstDeadline)
    );
  }
}
