import type RAPIER from "@dimforge/rapier3d-compat";
import {
  hasFiniteBallMotion,
  isCenteredBall,
  noPendingTranslation,
} from "./ball-identity";
import type { PlayerId } from "../core/scoring";
import { MechanismWatchdog } from "../core/mechanism-watchdog";
import { cornerFrame } from "../table/corners";
import { ShooterFeedLab } from "./shooter-feed-lab";
import { sweptBox } from "./swept-box";

type Ball = { id: string; body: RAPIER.RigidBody; collider: RAPIER.Collider };
type Phase =
  | "idle"
  | "opening"
  | "staging"
  | "driving"
  | "closing"
  | "clearing"
  | "aborted"
  | "done"
  | "fault";

/** Experimental single-ball transaction. The caller must reserve the shooter. */
export class ShooterFeedControllerLab {
  phase: Phase = "idle";
  fault: string | null = null;
  searchRequested = false;
  private searchPhase: "closing" | "opening" | null = null;
  private target: Ball | null = null;
  private failedPhase: Exclude<
    Phase,
    "idle" | "done" | "fault" | "aborted"
  > | null = null;
  private awaitingStep = false;
  private previous: { x: number; y: number; z: number } | null = null;
  private contacted = false;
  private strokeBefore = false;
  private pusherBefore = 0;
  private crossed = false;
  private stableSeconds = 0;
  private pendingDt = 0;
  private lastTick = -1;
  private stepsThisTick = 0;
  private maxStepsThisTick = 0;
  private progress = false;
  private occupied = false;
  private reference: { x: number; y: number; z: number } | null = null;
  private clearReference: number[] | null = null;
  private readonly watchdog = new MechanismWatchdog();
  private readonly owner: object;
  private readonly releaseOnDone: boolean;

  constructor(
    readonly hardware: ShooterFeedLab,
    readonly player: PlayerId,
    private readonly plunger: RAPIER.Collider,
    owner?: object,
    private readonly adaptiveStaging = false,
  ) {
    if (hardware.player !== player) throw new Error("Feed corner mismatch");
    if (
      !plunger.isValid() ||
      hardware.world.getCollider(plunger.handle) !== plunger
    )
      throw new Error("Plunger belongs to a different world");
    this.owner = owner ?? this;
    this.releaseOnDone = owner === undefined;
  }

  begin(target: Ball, tick: number): void {
    if (this.phase !== "idle") throw new Error("Feed is already in use");
    if (
      !isCenteredBall(this.hardware.world, target, true) ||
      !hasFiniteBallMotion(target.body)
    )
      throw new Error("Feed target is not staged under the hood");
    const p = target.body.translation(),
      start = this.hardware.ballStart;
    const v = target.body.linvel();
    if (
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z) > 0.006 ||
      Math.hypot(v.x, v.y, v.z) > 0.05
    )
      throw new Error("Feed target is not staged under the hood");
    if (this.hardware.pusher.phase !== "parked")
      throw new Error("Feed pusher is not parked");
    if (
      !this.hardware.claim(this.owner, this.releaseOnDone ? "feed" : "service")
    )
      throw new Error("Shooter feed is reserved");
    this.hardware.pusher.prepareStaging(p, this.adaptiveStaging);
    // Retain the selected identity, rather than a caller-owned mutable record.
    this.target = {
      id: target.id,
      body: target.body,
      collider: target.collider,
    };
    this.watchdog.begin(tick);
    this.lastTick = tick;
    this.reference = this.hardware.pusher.body.translation();
    this.hardware.gate.requestOpen(true);
    this.phase = "opening";
  }

  /** Undo only a standalone start before any physical step has occurred. */
  rollbackUnsteppedStart(): void {
    if (!this.releaseOnDone || !this.hardware.isOwnedBy(this.owner)) return;
    if (
      (this.phase !== "idle" && this.phase !== "opening") ||
      this.awaitingStep ||
      this.hardware.gate.openness > 0.001 ||
      !noPendingTranslation(this.hardware.gate.body) ||
      this.hardware.pusher.phase !== "parked" ||
      !noPendingTranslation(this.hardware.pusher.body)
    )
      throw new Error("Cannot roll back a moved feeder");
    this.hardware.gate.requestOpen(false);
    this.watchdog.end();
    this.hardware.release(this.owner);
    this.target = null;
    this.phase = "aborted";
  }

  beforeStep(dt: number, tick: number, balls: readonly Ball[]): void {
    if (
      this.phase === "idle" ||
      this.phase === "done" ||
      this.phase === "aborted" ||
      this.phase === "fault"
    )
      return;
    if (this.awaitingStep) return this.fail("Feed step was not completed");
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 480 + 1e-8 ||
      Math.abs(dt - this.hardware.world.timestep) > 1e-8 ||
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1 ||
      (tick === this.lastTick &&
        this.stepsThisTick >=
          Math.max(this.maxStepsThisTick, Math.ceil(1 / (240 * dt) - 1e-6))) ||
      new Set(balls.map((ball) => ball.id)).size !== balls.length
    ) {
      this.fail("Invalid feed step");
      throw new RangeError(this.fault!);
    }
    const previousTick = this.lastTick;
    if (tick !== previousTick) {
      this.stepsThisTick = 0;
      this.maxStepsThisTick = 0;
    }
    this.stepsThisTick++;
    this.maxStepsThisTick = Math.max(
      this.maxStepsThisTick,
      Math.ceil(1 / (240 * dt) - 1e-6),
    );
    // Count a faulting microstep against its actual tick, even when validation
    // below returns early after the target disappeared.
    this.lastTick = tick;
    if (this.phase === "clearing") {
      if (
        balls.some((ball) => !isCenteredBall(this.hardware.world, ball, false))
      )
        return this.fail("Invalid feed clearance ball");
      const sweeps = balls.map(({ body }) => {
        const from = body.translation(),
          v = body.linvel();
        return {
          from,
          to: {
            x: from.x + v.x * dt,
            y: from.y + v.y * dt,
            z: from.z + v.z * dt,
          },
          radius: 0.0135,
        };
      });
      this.awaitingStep = true;
      if (this.hardware.pusher.phase !== "parked") {
        this.hardware.gate.body.setNextKinematicTranslation(
          this.hardware.gate.body.translation(),
        );
        this.hardware.pusher.step(dt, sweeps);
      } else {
        this.hardware.gate.requestOpen(false);
        this.hardware.gate.step(dt, sweeps);
      }
      const p = this.hardware.pusher.body.translation();
      const pose = [
        p.x,
        p.y,
        p.z,
        this.hardware.gate.openness * this.hardware.gate.travel,
      ];
      if (
        !this.clearReference ||
        pose.some(
          (value, i) => Math.abs(value - this.clearReference![i]) >= 0.001,
        )
      ) {
        this.clearReference = pose;
        this.progress = true;
      }
      if (tick !== previousTick) {
        if (this.progress) this.searchRequested = false;
        const event = this.watchdog.advance(tick, this.progress);
        this.progress = false;
        if (event.search) this.searchRequested = true;
        if (event.recovery) this.fail("Feed clearance did not make progress");
      }
      return;
    }
    const index = balls.findIndex((ball) => ball.id === this.target!.id);
    if (
      index < 0 ||
      balls[index].body !== this.target!.body ||
      balls[index].collider !== this.target!.collider ||
      balls.some((ball) => !isCenteredBall(this.hardware.world, ball, false))
    )
      return this.fail("Feed target changed or disappeared");
    // A reserved ball may have slept while the shooter was occupied. Rapier
    // must resolve its contact with the moving striker on the next microstep.
    if (this.target!.body.isSleeping()) this.target!.body.wakeUp();
    const sweeps = balls.map(({ body }) => {
      const from = body.translation(),
        v = body.linvel();
      return {
        from,
        to: {
          x: from.x + v.x * dt,
          y: from.y + v.y * dt,
          z: from.z + v.z * dt,
        },
        radius: 0.0135,
      };
    });
    const frame = cornerFrame(this.player),
      side = this.player === 1 || this.player === 3 ? 1 : -1;
    const local = (p: { x: number; y: number; z: number }) => {
      const d = {
        x: p.x - frame.origin.x,
        y: p.y - frame.origin.y,
        z: p.z - frame.origin.z,
      };
      return {
        x: d.x * frame.inward.x + d.y * frame.inward.y + d.z * frame.inward.z,
        y: d.x * frame.normal.x + d.y * frame.normal.y + d.z * frame.normal.z,
        z:
          side *
          (d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z),
      };
    };
    const occupied = balls.some((ball, i) => {
      if (i === index) return false;
      const p = ball.body.translation(),
        v = ball.body.linvel();
      return sweptBox(
        {
          from: local(p),
          to: local({
            x: p.x + v.x * 0.25,
            y: p.y + v.y * 0.25,
            z: p.z + v.z * 0.25,
          }),
          radius: 0.0185,
        },
        { x: 0.02, y: -0.02, z: 0.21 },
        { x: 0.44, y: 0.12, z: 0.34 },
      );
    });
    this.occupied = occupied;
    if (this.searchPhase === "closing") this.hardware.gate.requestOpen(false);
    else if (this.searchPhase === "opening")
      this.hardware.gate.requestOpen(!occupied);
    else if (this.phase === "opening" || this.phase === "staging")
      this.hardware.gate.requestOpen(!occupied);
    this.previous = this.target!.body.translation();
    this.strokeBefore = this.hardware.pusher.phase === "driving";
    this.pusherBefore = this.hardware.pusher.forwardPosition;
    this.pendingDt = dt;
    this.awaitingStep = true;
    const previousPhase = this.phase;
    this.hardware.gate.step(dt, sweeps);
    const searching = this.searchPhase !== null;
    if (searching || (this.phase === "driving" && occupied))
      this.hardware.pusher.body.setNextKinematicTranslation(
        this.hardware.pusher.body.translation(),
      );
    else this.hardware.pusher.step(dt, sweeps, sweeps[index]);
    if (this.searchPhase === "closing" && this.hardware.gate.openness < 0.001)
      this.searchPhase = "opening";
    else if (
      this.searchPhase === "opening" &&
      this.hardware.gate.openness > 0.999
    )
      this.searchPhase = null;
    if (
      !searching &&
      this.phase === "opening" &&
      !occupied &&
      this.hardware.gate.openness > 0.999
    ) {
      this.hardware.pusher.stage();
      this.phase = "staging";
    } else if (
      !searching &&
      this.phase === "staging" &&
      !occupied &&
      this.hardware.gate.openness > 0.999 &&
      this.hardware.pusher.phase === "staged"
    ) {
      this.hardware.pusher.drive();
      this.phase = "driving";
    } else if (
      !searching &&
      this.phase === "driving" &&
      this.hardware.pusher.phase === "parked"
    ) {
      if (!this.contacted || !this.crossed)
        return this.fail(
          "Feed did not confirm a striker contact and lane crossing",
        );
      this.hardware.gate.requestOpen(false);
      this.phase = "closing";
    }
    if (previousPhase !== this.phase) this.progress = true;
    const position = this.hardware.pusher.body.translation();
    if (
      !this.reference ||
      Math.hypot(
        position.x - this.reference.x,
        position.y - this.reference.y,
        position.z - this.reference.z,
      ) >= 0.001
    ) {
      this.reference = position;
      this.progress = true;
    }
    if (this.progress && !searching) this.searchRequested = false;
    if (tick !== previousTick) {
      const event = this.watchdog.advance(tick, this.progress);
      this.progress = false;
      if (event.search) {
        this.searchRequested = true;
        if (
          (this.phase === "opening" || this.phase === "staging") &&
          this.hardware.gate.openness > 0.05
        )
          this.searchPhase = "closing";
      }
      if (event.recovery) this.fail("Feed did not make progress");
    }
  }

  afterStep(world: RAPIER.World): void {
    if (
      this.phase === "fault" ||
      this.phase === "done" ||
      this.phase === "aborted" ||
      this.phase === "idle"
    )
      return;
    if (world !== this.hardware.world) return this.fail("Feed world changed");
    if (this.phase === "clearing") {
      if (!this.awaitingStep)
        return this.fail("Unexpected feed clearance completion");
      this.awaitingStep = false;
      if (
        this.hardware.pusher.phase === "parked" &&
        this.hardware.gate.openness < 0.001
      ) {
        this.phase = "aborted";
        this.watchdog.end();
        this.searchRequested = false;
        if (this.releaseOnDone) this.hardware.release(this.owner);
      }
      return;
    }
    if (!this.awaitingStep || !this.previous || !this.target)
      return this.fail("Unexpected feed completion");
    this.awaitingStep = false;
    if (
      this.phase === "driving" &&
      this.strokeBefore &&
      this.hardware.pusher.forwardPosition > this.pusherBefore + 1e-7
    )
      world.contactPair(
        this.hardware.pusher.collider,
        this.target.collider,
        (manifold) => {
          for (let i = 0; i < manifold.numContacts(); i++)
            if (manifold.contactImpulse(i) > 1e-5) this.contacted = true;
        },
      );
    const frame = cornerFrame(this.player),
      side = this.player === 1 || this.player === 3 ? 1 : -1;
    const local = (p: { x: number; y: number; z: number }) => {
      const d = {
        x: p.x - frame.origin.x,
        y: p.y - frame.origin.y,
        z: p.z - frame.origin.z,
      };
      return {
        u: d.x * frame.inward.x + d.y * frame.inward.y + d.z * frame.inward.z,
        s:
          side *
          (d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z),
        h: d.x * frame.normal.x + d.y * frame.normal.y + d.z * frame.normal.z,
      };
    };
    const a = local(this.previous),
      b = local(this.target.body.translation());
    if (
      this.contacted &&
      a.s > 0.292 &&
      b.s <= 0.292 &&
      b.u > 0.16 &&
      b.u < 0.26 &&
      b.h > 0 &&
      b.h < 0.06
    )
      this.crossed = true;
    const v = this.target.body.linvel();
    let atPlunger = false;
    world.contactPair(this.plunger, this.target.collider, (manifold) => {
      if (manifold.numSolverContacts()) atPlunger = true;
    });
    const spin = this.target.body.angvel();
    const settled =
      atPlunger &&
      b.u > 0.085 &&
      b.u < 0.125 &&
      Math.abs(b.s - 0.26) < 0.02 &&
      Math.hypot(v.x, v.y, v.z) < 0.05 &&
      Math.hypot(spin.x, spin.y, spin.z) * 0.0135 < 0.05;
    this.stableSeconds = settled ? this.stableSeconds + this.pendingDt : 0;
    if (
      this.phase === "closing" &&
      !this.occupied &&
      this.hardware.gate.openness < 0.001 &&
      this.stableSeconds >= 0.1
    ) {
      this.phase = "done";
      this.watchdog.end();
      if (this.releaseOnDone) this.hardware.release(this.owner);
    }
  }

  /** Abort a pending operation before its next physics step. */
  cancel(): void {
    if (
      this.phase !== "idle" &&
      this.phase !== "done" &&
      this.phase !== "aborted" &&
      this.phase !== "fault"
    )
      this.fail("Feed cancelled");
  }

  /** Keep a faulted, motionless actuator synchronized while service is full. */
  holdFaultTick(tick: number): void {
    if (
      this.phase !== "fault" ||
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1
    )
      throw new RangeError("Invalid held feed tick");
    if (tick !== this.lastTick) {
      this.stepsThisTick = 0;
      this.maxStepsThisTick = 0;
    }
    this.lastTick = tick;
  }

  /** Withdraw safely after the caller has removed the unreachable body. */
  clearAfterRemoval(tick: number): void {
    if (
      this.phase !== "fault" ||
      !this.target ||
      this.hardware.world.getRigidBody(this.target.body.handle) ===
        this.target.body
    )
      throw new Error("Feed target has not been removed");
    if (
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1
    )
      throw new RangeError("Invalid feed clearance tick");
    this.hardware.pusher.withdrawAfterRemoval();
    this.watchdog.end();
    this.watchdog.begin(tick);
    if (tick !== this.lastTick) {
      this.stepsThisTick = 0;
      this.maxStepsThisTick = 0;
    }
    this.lastTick = tick;
    this.awaitingStep = false;
    this.searchRequested = false;
    this.progress = false;
    const p = this.hardware.pusher.body.translation();
    this.clearReference = [
      p.x,
      p.y,
      p.z,
      this.hardware.gate.openness * this.hardware.gate.travel,
    ];
    this.fault = null;
    this.failedPhase = null;
    this.phase = "clearing";
  }

  /** Resume a stopped transaction after the caller has addressed its fault. */
  retry(tick: number): void {
    if (this.phase !== "fault" || !this.failedPhase || !this.target)
      throw new Error("Feed has no stopped transaction");
    if (this.failedPhase === "clearing")
      throw new Error("Use guarded feed clearance after removal");
    if (
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1
    )
      throw new RangeError("Invalid feed retry tick");
    if (
      !isCenteredBall(this.hardware.world, this.target, true) ||
      !hasFiniteBallMotion(this.target.body)
    )
      throw new Error("Feed stroke requires physical restaging");
    let phase = this.failedPhase;
    if (phase === "driving" && this.hardware.pusher.phase === "parked") {
      const p = this.target.body.translation(),
        v = this.target.body.linvel(),
        start = this.hardware.ballStart;
      if (
        Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z) > 0.006 ||
        Math.hypot(v.x, v.y, v.z) > 0.05
      )
        throw new Error("Feed stroke requires physical restaging");
      this.hardware.pusher.stage();
      this.contacted = false;
      this.crossed = false;
      phase = "staging";
    }
    this.phase = phase;
    this.failedPhase = null;
    this.fault = null;
    this.searchRequested = false;
    this.searchPhase = null;
    this.awaitingStep = false;
    this.watchdog.end();
    this.watchdog.begin(tick);
    if (tick !== this.lastTick) {
      this.stepsThisTick = 0;
      this.maxStepsThisTick = 0;
    }
    this.lastTick = tick;
    this.progress = false;
    this.reference = this.hardware.pusher.body.translation();
    if (this.phase === "driving" || this.phase === "staging")
      this.hardware.gate.requestOpen(true);
    else if (this.phase === "closing") this.hardware.gate.requestOpen(false);
  }

  replayState() {
    return {
      adaptiveStaging: this.adaptiveStaging,
      player: this.player,
      phase: this.phase,
      fault: this.fault,
      failedPhase: this.failedPhase,
      searchRequested: this.searchRequested,
      searchPhase: this.searchPhase,
      targetId: this.target?.id ?? null,
      awaitingStep: this.awaitingStep,
      previous: this.previous ? { ...this.previous } : null,
      contacted: this.contacted,
      strokeBefore: this.strokeBefore,
      pusherBefore: this.pusherBefore,
      crossed: this.crossed,
      stableSeconds: this.stableSeconds,
      pendingDt: this.pendingDt,
      lastTick: this.lastTick,
      stepsThisTick: this.stepsThisTick,
      maxStepsThisTick: this.maxStepsThisTick,
      progress: this.progress,
      occupied: this.occupied,
      reference: this.reference ? { ...this.reference } : null,
      clearReference: this.clearReference ? [...this.clearReference] : null,
      watchdog: this.watchdog.replayState(),
    };
  }

  private fail(message: string): void {
    if (
      this.phase !== "idle" &&
      this.phase !== "done" &&
      this.phase !== "aborted" &&
      this.phase !== "fault"
    )
      this.failedPhase = this.phase;
    this.fault = message;
    this.phase = "fault";
    this.hardware.gate.hold();
    this.hardware.gate.body.setNextKinematicTranslation(
      this.hardware.gate.body.translation(),
    );
    this.hardware.pusher.body.setNextKinematicTranslation(
      this.hardware.pusher.body.translation(),
    );
  }
}
