import type RAPIER from "@dimforge/rapier3d-compat";
import { TICKS_PER_SECOND } from "../core/clock";
import type { LockCycle } from "../core/lock";
import type { PlayerId } from "../core/scoring";
import type { SessionRules } from "../core/session-rules";
import { LOCK_LANE, type RampLockHardware } from "../physics/ramp-lock";
import type { ReturnRamp } from "../physics/return-ramp";

/** A ball must stay this slow at a stop for this long to count as held. */
const SETTLE_SPEED = 0.02;
const SETTLE_MICROSTEPS = 24;
/** A reserved ball that has not entered the lane by then went elsewhere. */
const ENTRY_TIMEOUT_TICKS = Math.round(1.5 * TICKS_PER_SECOND);
/** A reserved ball in the lane that has not settled by then is released. */
const SETTLE_TIMEOUT_TICKS = 3 * TICKS_PER_SECOND;
/** Pause after the second capture before the first stored ball rolls out. */
const RELEASE_DELAY_TICKS = Math.round(0.5 * TICKS_PER_SECOND);
/** Spacing of the two stored releases; the rules require at least 250 ms. */
const RELEASE_SPACING_TICKS = Math.round(0.3 * TICKS_PER_SECOND);

export interface LockBallState {
  readonly id: string;
  readonly body: RAPIER.RigidBody;
}

export interface LockStepResult {
  /** A second capture started multiball; score it for this ball. */
  readonly multiball: string | null;
  /** A ball came to rest in a well and was captured. */
  readonly captured: string | null;
}

/**
 * Drives one corner's lock lane from its lock cycle: it reserves a capture
 * when a ball crosses the ramp's crest while the lock is lit, opens the flap
 * for that ball only, commits the capture once the ball rests at a stop, and
 * releases stored balls by dropping their stops. The cycle owns the rules
 * (deadlines, capacity, extras); this class owns the hardware sequence.
 */
export class LockController {
  private pending: {
    id: string;
    ballId: string;
    tick: number;
    entered: boolean;
  } | null = null;
  /** Balls captured in the front and rear wells, in capture order. */
  private readonly wells: { front: string | null; rear: string | null } = {
    front: null,
    rear: null,
  };
  /** Stored balls released and still on their way out over the lip. */
  private readonly leaving = new Set<string>();
  /** Live balls in the lane without a reservation. */
  private readonly strays = new Set<string>();
  /** Strays the rules would not capture; they leave when nothing is held. */
  private readonly rejected = new Set<string>();
  private readonly settled = new Map<string, number>();
  private release: { front: number; rear: number } | null = null;
  private extras: string[] = [];
  private readonly fed = new Set<string>();
  private timeoutEjection: string | null = null;
  private serial = 0;

  constructor(
    readonly player: PlayerId,
    readonly hardware: RampLockHardware,
    private readonly ramp: ReturnRamp,
    private readonly cycle: LockCycle,
    private readonly rules: SessionRules,
  ) {}

  get id(): string {
    return `lock-${this.player}`;
  }

  /**
   * A live ball crossed this corner's crest. Reserve a capture for it when
   * the lock is admitting and nothing else is on the ramp or in the lane,
   * then open the flap for it. The flap opens only for a reserved ball.
   */
  offer(ballId: string, tick: number): boolean {
    const state = this.cycle.state;
    if (state !== "lit" && state !== "one-held") return false;
    if (this.pending || this.release || this.timeoutEjection) return false;
    if (this.strays.size > 0 || this.leaving.size > 0) return false;
    // A following ball could reach the open flap behind this one.
    const others = this.ramp.passages
      .replayState()
      .filter((p) => p.ballId !== ballId);
    if (others.length > 0) return false;
    const ready =
      this.hardware.stopUp("front") &&
      (state === "lit" || this.hardware.stopUp("rear"));
    if (!ready) return false;
    const id = `${this.id}-${tick}-${this.serial++}`;
    if (!this.cycle.reserve(id, ballId, tick)) return false;
    this.pending = { id, ballId, tick, entered: false };
    this.hardware.requestFlap(true);
    return true;
  }

  /** Abort a reservation whose ball can no longer be captured. */
  abandon(ballId: string): void {
    if (this.pending?.ballId !== ballId) return;
    this.cycle.abort(this.pending.id);
    this.pending = null;
    this.hardware.requestFlap(false);
  }

  /** Call once per microstep after the physics step. */
  step(
    tick: number,
    balls: readonly LockBallState[],
    previous: ReadonlyMap<string, RAPIER.Vector>,
  ): LockStepResult {
    let multiball: string | null = null,
      captured: string | null = null;
    const inventory = this.rules.inventory;
    for (const ball of balls) {
      const from = previous.get(ball.id);
      if (!from) continue;
      const to = ball.body.translation();
      const crossing = this.hardware.crossings(from, to);
      if (crossing.entry !== null) {
        if (this.pending?.ballId === ball.id) {
          this.pending.entered = true;
          this.pending.tick = tick;
          this.ramp.passages.cancel(ball.id);
          this.hardware.requestFlap(false);
        } else if (inventory.get(ball.id).state === "live")
          this.strays.add(ball.id);
      }
      // A live ball can also get in backward over the lip while a stop is
      // down; any unowned live ball in the lane is handled as a stray.
      if (inventory.get(ball.id).state === "live" && this.hardware.inLane(to))
        this.strays.add(ball.id);
      // A released ball is back in play once it rolls over the lip, or
      // once it is no longer over the lane at all (knocked out over a wall).
      const out =
        crossing.lip !== null ||
        (this.leaving.has(ball.id) && !this.hardware.inLane(to));
      if (out) {
        this.strays.delete(ball.id);
        this.rejected.delete(ball.id);
        if (this.leaving.delete(ball.id)) {
          inventory.transition(ball.id, "ejecting", "live");
          if (this.timeoutEjection === ball.id) {
            this.cycle.confirmTimeoutEjection(ball.id, tick);
            this.timeoutEjection = null;
          }
        }
      }
    }
    // A stray that rolled back out of the lane's mouth is no longer in it.
    for (const id of [...this.strays]) {
      const ball = balls.find((b) => b.id === id);
      if (!ball || !this.hardware.inLane(ball.body.translation())) {
        this.strays.delete(id);
        this.rejected.delete(id);
      }
    }

    if (this.pending) {
      const ball = balls.find((b) => b.id === this.pending!.ballId);
      const { entered, ballId } = this.pending;
      if (
        !ball ||
        tick - this.pending.tick >
          (entered ? SETTLE_TIMEOUT_TICKS : ENTRY_TIMEOUT_TICKS)
      ) {
        this.abandon(ballId);
        // A ball that entered but never settled is now an ordinary stray.
        if (entered && ball) {
          this.strays.add(ballId);
          this.rejected.add(ballId);
        }
      }
    }

    // Capture any reserved or stray ball resting at an empty well.
    for (const ball of balls) {
      const candidate =
        this.pending?.entered && this.pending.ballId === ball.id
          ? "reserved"
          : this.strays.has(ball.id)
            ? "stray"
            : null;
      if (!candidate || this.rejected.has(ball.id)) continue;
      const well = this.restingWell(ball);
      const count = well ? (this.settled.get(ball.id) ?? 0) + 1 : 0;
      this.settled.set(ball.id, count);
      if (!well || count < SETTLE_MICROSTEPS) continue;
      this.settled.delete(ball.id);
      if (candidate === "stray") {
        // A ball that slipped in behind a reserved one is captured if the
        // rules allow it, and otherwise released as soon as nothing is held.
        if (this.pending || this.release) continue;
        const id = `${this.id}-${tick}-${this.serial++}`;
        if (!this.cycle.reserve(id, ball.id, tick)) {
          this.rejected.add(ball.id);
          continue;
        }
        this.pending = { id, ballId: ball.id, tick, entered: true };
        this.strays.delete(ball.id);
      }
      const reservation = this.pending!;
      const extras = this.cycle.capture(reservation.id, ball.id, tick);
      this.pending = null;
      this.wells[well] = ball.id;
      captured = ball.id;
      if (this.cycle.state === "releasing") {
        multiball = ball.id;
        this.extras = extras;
        this.fed.clear();
        const controller = this.rules.reducer.attribution(ball.id).controller;
        for (const [i, extra] of extras.entries())
          this.rules.shooters.enqueue({
            ballId: extra,
            // The lock fixes the destination, whoever scored the capture.
            seat: this.player,
            readyTick: tick + i,
            reason: "new-multiball",
            controller,
          });
        this.release = {
          front: tick + RELEASE_DELAY_TICKS,
          rear: tick + RELEASE_DELAY_TICKS + RELEASE_SPACING_TICKS,
        };
      }
    }

    this.runRelease(tick);
    this.runTimeout(tick);
    this.positionStops();
    return { multiball, captured };
  }

  private runRelease(tick: number): void {
    if (!this.release) return;
    const inventory = this.rules.inventory;
    for (const well of ["front", "rear"] as const) {
      const id = this.wells[well];
      if (!id || tick < this.release[well]) continue;
      inventory.transition(id, "locked", "ejecting");
      this.cycle.recordStoredRelease(id, tick);
      this.leaving.add(id);
      this.wells[well] = null;
    }
    if (this.wells.front || this.wells.rear) return;
    for (const extra of this.extras)
      if (
        !this.fed.has(extra) &&
        ["shooter", "live"].includes(inventory.get(extra).state)
      ) {
        this.cycle.recordExtraFeed(extra, tick);
        this.fed.add(extra);
      }
    if (this.fed.size === this.extras.length) {
      this.cycle.completeRelease(tick);
      this.release = null;
      this.extras = [];
      this.fed.clear();
    }
  }

  private runTimeout(tick: number): void {
    if (this.release || this.timeoutEjection || !this.cycle.timeoutDue(tick))
      return;
    const id = this.wells.front;
    if (!id) return;
    this.rules.inventory.transition(id, "locked", "ejecting");
    this.leaving.add(id);
    this.timeoutEjection = id;
    this.wells.front = null;
  }

  /**
   * Stops stand ready while a capture could happen and drop to let stored or
   * rejected balls out. The hardware refuses to raise a stop into a ball.
   */
  private positionStops(): void {
    const idle = this.release === null && this.timeoutEjection === null;
    const clearing =
      this.leaving.size > 0 || (this.rejected.size > 0 && !this.wells.front);
    this.hardware.requestStop(
      "front",
      this.wells.front !== null || (idle && !clearing),
    );
    // The rear stop closes the second well behind a held first ball.
    this.hardware.requestStop(
      "rear",
      this.wells.rear !== null || (this.wells.front !== null && idle),
    );
  }

  /** The empty well a slow ball in the lane is resting in, if any. */
  private restingWell(ball: LockBallState): "front" | "rear" | null {
    const p = ball.body.translation(),
      v = ball.body.linvel();
    if (Math.hypot(v.x, v.y, v.z) > SETTLE_SPEED) return null;
    if (!this.hardware.inLane(p)) return null;
    const { d } = this.hardware.laneCoordinates(p);
    const rest = (stop: number) => stop - LOCK_LANE.stopHalfThickness - 0.0135;
    const front = rest(LOCK_LANE.stopA),
      rear = rest(LOCK_LANE.stopA - LOCK_LANE.stopSpacing);
    if (
      !this.wells.front &&
      this.hardware.stopUp("front") &&
      Math.abs(d - front) < 0.006
    )
      return "front";
    // The second ball rests on the rear stop, or against the first ball
    // when the rear stop could not rise in time.
    if (
      this.wells.front &&
      !this.wells.rear &&
      ((this.hardware.stopUp("rear") && Math.abs(d - rear) < 0.006) ||
        Math.abs(d - (front - 0.027)) < 0.006)
    )
      return "rear";
    return null;
  }

  replayState() {
    return {
      pending: this.pending ? { ...this.pending } : null,
      wells: { ...this.wells },
      leaving: [...this.leaving].sort(),
      strays: [...this.strays].sort(),
      rejected: [...this.rejected].sort(),
      settled: [...this.settled].sort(([a], [b]) => (a < b ? -1 : 1)),
      release: this.release ? { ...this.release } : null,
      extras: [...this.extras],
      fed: [...this.fed].sort(),
      timeoutEjection: this.timeoutEjection,
      serial: this.serial,
      hardware: this.hardware.replayState(),
    };
  }
}
