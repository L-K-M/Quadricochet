import { TICKS_PER_SECOND } from "./clock";
import { Inventory } from "./inventory";
import { MatchClock } from "./match";
import { EventReducer } from "./reducer";
import { ScoreLedger, serve, type Attribution, type PlayerId } from "./scoring";
import { ShooterQueues } from "./shooter";
/** Rules ownership for one session; physics supplies confirmed crossings and launches. */
export class SessionRules {
  private readonly registered = new Set<string>();
  readonly inventory: Inventory;
  readonly match: MatchClock;
  readonly ledger: ScoreLedger;
  readonly reducer: EventReducer;
  readonly shooters = new ShooterQueues();
  constructor(
    readonly practiceSeat: PlayerId | null = null,
    baseCount = 4,
    seed = 0,
    rotation = 0,
    onFeature?: (
      featureId: string,
      ballId: string,
      tick: number,
      attribution: Attribution,
    ) => boolean | { accepted: boolean; bonus?: "bank" },
    beforeDrain?: (ballId: string) => void,
    onRotor?: (
      featureId: string,
      ballId: string,
      impulse: number,
      attribution: Attribution,
    ) => void,
    onRotorStep?: (
      featureId: string,
      tick: number,
      microstep: number,
    ) => { turns: number; driver: PlayerId | null },
  ) {
    if (practiceSeat === null && baseCount !== 4)
      throw new RangeError("Competitive mode requires four base balls");
    this.inventory = new Inventory(baseCount);
    this.match = new MatchClock(practiceSeat !== null, rotation, seed, () =>
      this.freezeAtResults(),
    );
    this.ledger = new ScoreLedger(practiceSeat !== null);
    this.reducer = new EventReducer(this.ledger, {
      drain: (ballId, defending, tick) => {
        beforeDrain?.(ballId);
        this.drain(ballId, defending, tick);
      },
      score: onFeature,
      rotor: onRotor,
      rotorStep: onRotorStep,
    });
  }
  step(
    runTick: (tick: number, opening: PlayerId | null) => void | false,
  ): boolean {
    return this.match.step(runTick);
  }
  /** Partial logical state for replay work; physical mechanisms are separate. */
  replayState() {
    return {
      practiceSeat: this.practiceSeat,
      registered: [...this.registered].sort(),
      inventory: this.inventory.replayState(),
      match: this.match.replayState(),
      ledger: this.ledger.replayState(),
      reducer: this.reducer.replayState(),
      shooters: this.shooters.replayState(),
    };
  }
  /** Restore the three rule owners if a synchronous recovery fails. */
  recoveryCheckpoint(): () => void {
    const inventory = this.inventory.recoveryCheckpoint();
    const reducer = this.reducer.recoveryCheckpoint();
    const shooters = this.shooters.recoveryCheckpoint();
    let restored = false;
    return () => {
      if (restored) throw new Error("Recovery checkpoint already restored");
      restored = true;
      inventory();
      reducer();
      shooters();
    };
  }
  resume(): void {
    this.match.resume();
  }
  private freezeAtResults(): void {
    if (this.match.phase === "results") {
      this.inventory.cancelPendingCaptures();
      for (const id of this.inventory.retireUnlaunchedExtras())
        this.shooters.cancel(id);
      this.ledger.freeze();
      this.reducer.freeze();
    }
  }
  loadBase(id: string, owner: PlayerId): void {
    this.inventory.transition(id, "trough", "shooter");
    this.prepareTroughBall(id, owner);
  }
  /** Register a physical ball entering the visible feeder while still queued. */
  prepareTroughBall(id: string, owner: PlayerId): void {
    if (!this.registered.has(id)) {
      this.reducer.addBall(id, serve(owner), false);
      this.registered.add(id);
    }
  }
  recover(id: string, seat: PlayerId, tick: number): void {
    const attribution = this.reducer.attribution(id);
    this.reducer.suspend(id);
    this.inventory.recover(id);
    this.shooters.enqueue({
      ballId: id,
      seat,
      readyTick: tick,
      reason: "recovery",
      attribution,
    });
  }
  recoverShooter(
    id: string,
    seat: PlayerId,
    tick: number,
    destination: PlayerId = seat,
  ): void {
    if (
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      ![1, 2, 3, 4].includes(destination)
    )
      throw new RangeError("Invalid shooter recovery destination or tick");
    const current = this.shooters.occupant(seat);
    if (!current || current.ballId !== id)
      throw new Error("Shooter recovery mismatch");
    const attribution =
      current.reason === "new-multiball"
        ? { controller: current.controller, attackEligible: false }
        : current.reason === "recovery"
          ? current.attribution
          : this.reducer.attribution(id);
    this.shooters.removeForRecovery(seat, id);
    this.inventory.recover(id);
    this.shooters.enqueue({
      ballId: id,
      seat: destination,
      // A retry is immediately eligible but keeps its prior queue age, so a
      // stalled earlier transfer does not move behind later waiting balls.
      readyTick: Math.min(current.readyTick, tick),
      reason: "recovery",
      attribution,
    });
  }
  recoverTrough(
    id: string,
    seat: PlayerId,
    tick: number,
    destination: PlayerId = seat,
  ): void {
    if (
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      ![1, 2, 3, 4].includes(destination)
    )
      throw new RangeError("Invalid trough recovery destination or tick");
    const queued = this.shooters
      .queued(seat)
      .find((serve) => serve.ballId === id);
    const attribution =
      queued?.reason === "new-multiball"
        ? { controller: queued.controller, attackEligible: false }
        : queued?.reason === "recovery"
          ? queued.attribution
          : this.reducer.attribution(id);
    if (
      !queued ||
      this.inventory.get(id).state !== "trough" ||
      !this.shooters.replaceQueuedRecovery(
        id,
        destination,
        Math.min(queued.readyTick, tick),
        attribution,
      )
    )
      throw new Error("Trough recovery mismatch");
  }
  launchBase(id: string, owner: PlayerId, preserved?: Attribution): void {
    this.inventory.transition(id, "shooter", "live");
    this.reducer.reactivate(id, preserved ?? serve(owner));
  }
  /** Development-only: field an extra token through the real shooter queue. */
  debugExtra(seat: PlayerId, tick: number): void {
    const id = this.inventory.debugExtra();
    this.shooters.enqueue({
      ballId: id,
      seat,
      readyTick: tick,
      reason: "new-multiball",
      controller: null,
    });
  }
  private drain(ballId: string, defending: PlayerId, tick: number): void {
    const token = this.inventory.get(ballId);
    this.inventory.transition(ballId, "live", "draining");
    if (token.base) {
      this.inventory.transition(ballId, "draining", "trough");
      this.shooters.enqueue({
        ballId,
        seat: this.practiceSeat ?? defending,
        readyTick: tick + 2 * TICKS_PER_SECOND,
        reason: "normal-drain-return",
      });
    } else this.inventory.transition(ballId, "draining", "retired");
  }
}
