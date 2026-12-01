import type RAPIER from "@dimforge/rapier3d-compat";
import { MechanismWatchdog } from "../core/mechanism-watchdog";
import { cornerFrame } from "../table/corners";
import { ShooterFeedControllerLab } from "./shooter-feed-controller-lab";
import { ServiceTrayLab } from "./service-tray-lab";
import type { ServiceOverflowLab } from "./service-overflow-lab";
import {
  hasFiniteBallMotion,
  isCenteredBall,
  noPendingTranslation,
} from "./ball-identity";
import { sweptBox } from "./swept-box";

type Ball = { id: string; body: RAPIER.RigidBody; collider: RAPIER.Collider };
type Phase =
  | "idle"
  | "staging"
  | "opening-entry"
  | "opening-tray"
  | "driving"
  | "closing"
  | "opening-stop"
  | "feeding"
  | "resetting"
  | "clearing-feed"
  | "clearing"
  | "aborted"
  | "done"
  | "fault";

/** Experimental same-body service transaction used by the opt-in game mode. */
export class ServiceTrayControllerLab {
  phase: Phase = "idle";
  fault: string | null = null;
  searchRequested = false;
  private target: Ball | null = null;
  private failedPhase: Exclude<
    Phase,
    "idle" | "done" | "fault" | "aborted"
  > | null = null;
  private stoppedTarget: { x: number; y: number; z: number } | null = null;
  private feed: ShooterFeedControllerLab | null = null;
  private awaiting = false;
  private feedStepped = false;
  private contacted = false;
  private crossed = false;
  private strokeBefore = false;
  private pusherBefore = 0;
  private previous: { x: number; y: number; z: number } | null = null;
  private reference: number[] | null = null;
  private progress = false;
  private lastTick = -1;
  private stepsThisTick = 0;
  private readonly microsteps: number;
  private readonly watch = new MechanismWatchdog();
  private watchActive = false;
  private bestDistance = Infinity;
  private readonly protectedPockets: readonly ServiceOverflowLab[];

  constructor(
    readonly hardware: ServiceTrayLab,
    protectedPockets: readonly ServiceOverflowLab[] = [],
    private readonly adaptiveFeedStaging = false,
  ) {
    if (protectedPockets.some((pocket) => pocket.tray.world !== hardware.world))
      throw new Error("Protected overflow pocket belongs to another world");
    if (new Set(protectedPockets).size !== protectedPockets.length)
      throw new Error("Duplicate protected overflow pocket");
    this.protectedPockets = [...protectedPockets];
    this.microsteps = Math.round(1 / (240 * hardware.world.timestep));
    if (
      ![2, 4].includes(this.microsteps) ||
      Math.abs(hardware.world.timestep - 1 / (240 * this.microsteps)) > 1e-8
    )
      throw new RangeError("Unsupported service timestep");
  }

  replayState() {
    return {
      adaptiveFeedStaging: this.adaptiveFeedStaging,
      phase: this.phase,
      fault: this.fault,
      searchRequested: this.searchRequested,
      targetId: this.target?.id ?? null,
      protectedPockets: this.protectedPockets.map(
        (pocket) => pocket.tray.player,
      ),
      failedPhase: this.failedPhase,
      stoppedTarget: this.stoppedTarget ? { ...this.stoppedTarget } : null,
      awaiting: this.awaiting,
      feedStepped: this.feedStepped,
      contacted: this.contacted,
      crossed: this.crossed,
      strokeBefore: this.strokeBefore,
      pusherBefore: this.pusherBefore,
      previous: this.previous ? { ...this.previous } : null,
      reference: this.reference ? [...this.reference] : null,
      progress: this.progress,
      lastTick: this.lastTick,
      stepsThisTick: this.stepsThisTick,
      watchActive: this.watchActive,
      bestDistance: Number.isFinite(this.bestDistance)
        ? this.bestDistance
        : null,
      watchdog: this.watch.replayState(),
      pusher: this.hardware.pusher.replayState(),
      gate: this.hardware.gate.replayState(),
      entryGate: this.hardware.entryGate.replayState(),
      stop: this.hardware.stop.replayState(),
      feed: this.feed?.replayState() ?? null,
    };
  }

  begin(ball: Ball, tick: number): void {
    if (this.phase !== "idle") throw new Error("Service tray is busy");
    if (
      !isCenteredBall(this.hardware.world, ball, true) ||
      !hasFiniteBallMotion(ball.body)
    )
      throw new Error("Service ball is not safely staged");
    const p = ball.body.translation(),
      v = ball.body.linvel(),
      start = this.hardware.ballStart;
    if (
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z) > 0.006 ||
      Math.hypot(v.x, v.y, v.z) > 0.05 ||
      this.hardware.pusher.phase !== "parked" ||
      this.hardware.gate.openness > 0.001 ||
      this.hardware.entryGate.openness > 0.001 ||
      this.hardware.stop.openness > 0.001 ||
      this.hardware.feed.gate.openness > 0.001 ||
      this.hardware.feed.pusher.phase !== "parked" ||
      !this.hardware.lane.plunger.readyToCharge
    )
      throw new Error("Service ball is not safely staged");
    if (!this.hardware.feed.claim(this, "service"))
      throw new Error("Shooter feed is reserved");
    this.target = { id: ball.id, body: ball.body, collider: ball.collider };
    this.watch.begin(tick);
    this.watchActive = true;
    this.lastTick = tick;
    const destination = this.hardware.feed.ballStart;
    this.bestDistance = Math.hypot(
      p.x - destination.x,
      p.y - destination.y,
      p.z - destination.z,
    );
    this.hardware.pusher.stage();
    this.phase = "staging";
  }

  /** Undo a claimed service start only before any actuator has moved. */
  rollbackUnsteppedStart(): void {
    if (!this.hardware.feed.isOwnedBy(this)) return;
    if (
      (this.phase !== "idle" && this.phase !== "staging") ||
      this.awaiting ||
      [this.hardware.gate, this.hardware.entryGate, this.hardware.stop].some(
        (gate) => gate.openness > 0.001 || !noPendingTranslation(gate.body),
      )
    )
      throw new Error("Cannot roll back a moved service transfer");
    this.hardware.pusher.rollbackUnsteppedStage();
    this.watch.end();
    this.watchActive = false;
    this.hardware.feed.release(this);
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
    if (this.awaiting) return this.fail("Service step was not completed");
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 480 + 1e-8 ||
      Math.abs(dt - this.hardware.world.timestep) > 1e-8 ||
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1 ||
      (tick === this.lastTick && this.stepsThisTick >= this.microsteps) ||
      new Set(balls.map((ball) => ball.id)).size !== balls.length
    ) {
      this.fail("Invalid service step");
      throw new RangeError(this.fault!);
    }
    const previousTick = this.lastTick;
    this.stepsThisTick = tick === previousTick ? this.stepsThisTick + 1 : 1;
    // Retain the consumed microstep if a target validation fails below.
    this.lastTick = tick;
    if (this.phase === "clearing" || this.phase === "clearing-feed") {
      if (
        balls.some((ball) => !isCenteredBall(this.hardware.world, ball, false))
      )
        return this.fail("Invalid service clearance ball");
      for (const pocket of this.protectedPockets) pocket.synchronize(balls);
      this.awaiting = true;
      if (this.phase === "clearing-feed") {
        this.feed!.beforeStep(dt, tick, balls);
        this.searchRequested = this.feed!.searchRequested;
      } else {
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
        const gates = [
          this.hardware.gate,
          this.hardware.entryGate,
          this.hardware.stop,
        ];
        if (this.hardware.pusher.phase !== "parked") {
          for (const gate of gates)
            gate.body.setNextKinematicTranslation(gate.body.translation());
          this.hardware.pusher.step(dt, sweeps);
        } else {
          for (const gate of gates) {
            gate.requestOpen(false);
            gate.step(dt, sweeps);
          }
        }
        const p = this.hardware.pusher.body.translation();
        const pose = [
          p.x,
          p.y,
          p.z,
          ...gates.map((gate) => gate.openness * gate.travel),
        ];
        if (
          !this.reference ||
          pose.some((value, i) => Math.abs(value - this.reference![i]) >= 0.001)
        ) {
          this.reference = pose;
          this.progress = true;
        }
        if (tick !== previousTick) {
          if (this.progress) this.searchRequested = false;
          const event = this.watch.advance(tick, this.progress);
          this.progress = false;
          if (event.search) this.searchRequested = true;
          if (event.recovery)
            this.fail("Service clearance did not make progress");
        }
      }
      return;
    }
    const index = balls.findIndex((ball) => ball.id === this.target!.id);
    if (
      index < 0 ||
      !this.target!.body.isValid() ||
      !this.target!.collider.isValid() ||
      balls[index].body !== this.target!.body ||
      balls[index].collider !== this.target!.collider ||
      balls.some((ball) => !isCenteredBall(this.hardware.world, ball, false))
    )
      return this.fail("Service target changed or disappeared");
    for (const pocket of this.protectedPockets) pocket.synchronize(balls);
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
    const frame = cornerFrame(this.hardware.player),
      side = this.hardware.player === 1 || this.hardware.player === 3 ? 1 : -1;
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
      // Only a reserved, physically enclosed and stationary overflow ball can
      // be omitted from this broad conservative traffic box. Every individual
      // gate and striker below still receives every ball sweep.
      if (this.protectedPockets.some((pocket) => pocket.protects(ball)))
        return false;
      const p = ball.body.translation(),
        v = ball.body.linvel();
      const sweep = {
        from: local(p),
        to: local({
          x: p.x + v.x * 0.25,
          y: p.y + v.y * 0.25,
          z: p.z + v.z * 0.25,
        }),
        radius: 0.0185,
      };
      return (
        sweptBox(
          sweep,
          { x: 0.02, y: -0.02, z: 0.21 },
          { x: 0.44, y: 0.35, z: 0.34 },
        ) ||
        sweptBox(
          sweep,
          { x: 0.16, y: -0.02, z: 0.3 },
          { x: 0.36, y: 0.35, z: 0.395 },
        )
      );
    });
    this.previous = this.target!.body.translation();
    this.pusherBefore = this.hardware.pusher.forwardPosition;
    this.strokeBefore = this.hardware.pusher.phase === "driving";
    this.awaiting = true;
    this.feedStepped = false;
    const prior = this.phase;
    if (this.target!.body.isSleeping()) this.target!.body.wakeUp();
    if (
      this.phase === "driving" &&
      (this.hardware.gate.openness < 0.999 ||
        this.hardware.entryGate.openness < 0.999)
    )
      return this.fail("Service gate closed during striker travel");
    if (this.phase === "driving") {
      this.hardware.gate.requestOpen(true);
      this.hardware.entryGate.requestOpen(true);
    }
    if (occupied && this.phase !== "feeding" && this.phase !== "resetting") {
      for (const gate of [
        this.hardware.gate,
        this.hardware.entryGate,
        this.hardware.stop,
      ])
        gate.body.setNextKinematicTranslation(gate.body.translation());
      this.hardware.pusher.body.setNextKinematicTranslation(
        this.hardware.pusher.body.translation(),
      );
    } else {
      this.hardware.gate.step(dt, sweeps);
      this.hardware.entryGate.step(dt, sweeps);
      this.hardware.stop.step(dt, sweeps);
      if (this.phase === "staging" || this.phase === "driving")
        this.hardware.pusher.step(dt, sweeps, sweeps[index]);
      if (this.phase === "staging" && this.hardware.pusher.phase === "staged") {
        this.hardware.entryGate.requestOpen(true);
        this.phase = "opening-entry";
      } else if (
        this.phase === "opening-entry" &&
        this.hardware.entryGate.openness > 0.999
      ) {
        this.hardware.gate.requestOpen(true);
        this.phase = "opening-tray";
      } else if (
        this.phase === "opening-tray" &&
        this.hardware.gate.openness > 0.999 &&
        this.hardware.entryGate.openness > 0.999
      ) {
        this.hardware.pusher.drive();
        this.phase = "driving";
      } else if (
        this.phase === "closing" &&
        this.hardware.gate.openness < 0.001 &&
        this.hardware.entryGate.openness < 0.001
      ) {
        this.hardware.stop.requestOpen(true);
        this.phase = "opening-stop";
      } else if (
        this.phase === "opening-stop" &&
        this.hardware.stop.openness > 0.999
      ) {
        this.feed = new ShooterFeedControllerLab(
          this.hardware.feed,
          this.hardware.player,
          this.hardware.lane.plunger.body.collider(0),
          this,
          this.adaptiveFeedStaging,
        );
        try {
          this.feed.begin(this.target!, tick);
        } catch {
          return this.fail("Service ball did not settle at the feeder");
        }
        this.watch.end();
        this.watchActive = false;
        this.searchRequested = false;
        this.phase = "feeding";
      } else if (
        this.phase === "resetting" &&
        this.hardware.stop.openness < 0.001
      ) {
        this.phase = "done";
        this.watch.end();
        this.watchActive = false;
        this.hardware.feed.release(this);
      }
      if (this.phase === "feeding") {
        this.feed!.beforeStep(dt, tick, balls);
        this.feedStepped = true;
        this.searchRequested = this.feed!.searchRequested;
      }
    }
    if (this.phase !== prior) this.progress = true;
    const poses = [
      this.hardware.gate.openness,
      this.hardware.entryGate.openness,
      this.hardware.stop.openness,
    ];
    const pp = this.hardware.pusher.body.translation();
    poses.push(pp.x, pp.y, pp.z);
    if (
      !this.reference ||
      poses.some((value, i) => Math.abs(value - this.reference![i]) >= 0.001)
    ) {
      this.reference = poses;
      this.progress = true;
    }
    if (!occupied && this.phase === "driving") {
      const p = this.target!.body.translation(),
        destination = this.hardware.feed.ballStart;
      const distance = Math.hypot(
        p.x - destination.x,
        p.y - destination.y,
        p.z - destination.z,
      );
      if (distance < this.bestDistance - 0.001) {
        this.bestDistance = distance;
        this.progress = true;
      }
    }
    if (tick !== previousTick && this.watchActive) {
      if (this.progress) this.searchRequested = false;
      const event = this.watch.advance(tick, this.progress);
      this.progress = false;
      if (event.search) this.searchRequested = true;
      if (event.recovery) this.fail("Service transfer did not make progress");
    }
    if (this.phase === "done") this.awaiting = false;
  }

  afterStep(): void {
    if (
      this.phase === "idle" ||
      this.phase === "done" ||
      this.phase === "aborted" ||
      this.phase === "fault"
    )
      return;
    if (this.phase === "clearing-feed" || this.phase === "clearing") {
      if (!this.awaiting)
        return this.fail("Unexpected service clearance completion");
      this.awaiting = false;
      if (this.phase === "clearing-feed") {
        this.feed!.afterStep(this.hardware.world);
        if (this.feed!.fault)
          return this.fail(`Service feeder stopped: ${this.feed!.fault}`);
        if (this.feed!.phase === "aborted") {
          this.hardware.pusher.withdrawAfterRemoval();
          this.watch.begin(this.lastTick);
          this.watchActive = true;
          this.searchRequested = false;
          this.reference = this.clearancePose();
          this.phase = "clearing";
        }
      } else if (
        this.hardware.pusher.phase === "parked" &&
        [this.hardware.gate, this.hardware.entryGate, this.hardware.stop].every(
          (gate) => gate.openness < 0.001,
        )
      ) {
        this.watch.end();
        this.watchActive = false;
        this.hardware.feed.release(this);
        this.searchRequested = false;
        this.phase = "aborted";
      }
      return;
    }
    if (!this.awaiting || !this.previous || !this.target)
      return this.fail("Unexpected service completion");
    this.awaiting = false;
    if (this.phase === "driving") {
      if (
        this.strokeBefore &&
        this.hardware.pusher.forwardPosition > this.pusherBefore + 1e-7
      )
        this.hardware.world.contactPair(
          this.hardware.pusher.collider,
          this.target.collider,
          (m) => {
            for (let i = 0; i < m.numContacts(); i++)
              if (m.contactImpulse(i) > 0) this.contacted = true;
          },
        );
      const frame = cornerFrame(this.hardware.player),
        side =
          this.hardware.player === 1 || this.hardware.player === 3 ? 1 : -1;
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
      const before = local(this.previous),
        after = local(this.target.body.translation());
      if (
        this.contacted &&
        before.u >= 0.25 &&
        after.u < 0.25 &&
        after.s > 0.33 &&
        after.s < 0.39 &&
        after.h > 0 &&
        after.h < 0.06
      )
        this.crossed = true;
      if (this.hardware.pusher.phase === "parked") {
        const p = this.target.body.translation(),
          v = this.target.body.linvel(),
          start = this.hardware.feed.ballStart;
        if (
          !this.contacted ||
          !this.crossed ||
          Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z) > 0.006 ||
          Math.hypot(v.x, v.y, v.z) > 0.05
        )
          return this.fail("Service striker did not safely stage its target");
        this.hardware.gate.requestOpen(false);
        this.hardware.entryGate.requestOpen(false);
        this.phase = "closing";
        this.progress = true;
      }
    }
    if (this.feedStepped) {
      this.feed!.afterStep(this.hardware.world);
      if (this.feed!.fault)
        return this.fail(`Service feeder stopped: ${this.feed!.fault}`);
      if (this.feed!.phase === "done") {
        this.hardware.stop.requestOpen(false);
        this.watch.begin(this.lastTick);
        this.watchActive = true;
        this.searchRequested = false;
        this.phase = "resetting";
        this.progress = true;
      }
    }
  }

  cancel(): void {
    if (
      this.phase !== "idle" &&
      this.phase !== "done" &&
      this.phase !== "aborted" &&
      this.phase !== "fault"
    )
      this.fail("Service cancelled");
  }

  /** Keep a faulted, motionless transaction synchronized while service is full. */
  holdFaultTick(tick: number): void {
    if (
      this.phase !== "fault" ||
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1
    )
      throw new RangeError("Invalid held service tick");
    if (this.feed?.fault)
      this.feed.holdFaultTick(
        Math.min(tick, this.feed.replayState().lastTick + 1),
      );
    if (tick !== this.lastTick) this.stepsThisTick = 0;
    this.lastTick = tick;
  }

  /** Retain the feed until all actuators are safely parked after target removal. */
  clearAfterRemoval(tick: number): void {
    if (
      this.phase !== "fault" ||
      !this.target ||
      this.hardware.world.getRigidBody(this.target.body.handle) ===
        this.target.body
    )
      throw new Error("Service target has not been removed");
    if (
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1
    )
      throw new RangeError("Invalid service clearance tick");
    if (this.watchActive) this.watch.end();
    this.watchActive = false;
    if (this.feed?.fault) {
      // The outer controller can fail its target check before the nested
      // feeder sees this tick. Start its clearance at the next tick it can
      // accept; its first actual step still uses the caller's current tick.
      const feederTick = Math.min(tick, this.feed.replayState().lastTick + 1);
      this.feed.clearAfterRemoval(feederTick);
      this.phase = "clearing-feed";
    } else {
      this.hardware.pusher.withdrawAfterRemoval();
      this.watch.begin(tick);
      this.watchActive = true;
      this.phase = "clearing";
    }
    if (tick !== this.lastTick) this.stepsThisTick = 0;
    this.lastTick = tick;
    this.fault = null;
    this.failedPhase = null;
    this.searchRequested = false;
    this.awaiting = false;
    this.feedStepped = false;
    this.reference = this.clearancePose();
    this.progress = false;
  }

  /** Resume the same held transaction after its obstruction has been cleared. */
  retry(tick: number): void {
    if (this.phase !== "fault" || !this.failedPhase || !this.target)
      throw new Error("No stopped service transaction");
    if (this.failedPhase === "clearing" || this.failedPhase === "clearing-feed")
      throw new Error("Use guarded service clearance after removal");
    if (
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1 ||
      !this.target.body.isValid() ||
      !this.target.collider.isValid() ||
      !hasFiniteBallMotion(this.target.body) ||
      this.hardware.world.getRigidBody(this.target.body.handle) !==
        this.target.body ||
      this.hardware.world.getCollider(this.target.collider.handle) !==
        this.target.collider
    )
      throw new RangeError("Invalid service retry");
    const phase = this.failedPhase;
    if (phase === "driving" && this.hardware.pusher.phase === "parked")
      throw new Error("Service stroke requires physical restaging");
    const current = this.target.body.translation();
    if (
      this.stoppedTarget &&
      Math.hypot(
        current.x - this.stoppedTarget.x,
        current.y - this.stoppedTarget.y,
        current.z - this.stoppedTarget.z,
      ) > 0.0001
    )
      throw new Error("Service target moved while stopped");
    if (phase === "feeding" && this.feed?.fault) this.feed.retry(tick);
    if (this.watchActive) this.watch.end();
    this.watchActive = phase !== "feeding";
    if (this.watchActive) this.watch.begin(tick);
    this.phase = phase;
    this.failedPhase = null;
    this.stoppedTarget = null;
    this.fault = null;
    this.searchRequested = false;
    this.awaiting = false;
    this.feedStepped = false;
    this.progress = false;
    this.reference = null;
    if (tick !== this.lastTick) this.stepsThisTick = 0;
    this.lastTick = tick;
    const p = this.target.body.translation(),
      destination = this.hardware.feed.ballStart;
    this.bestDistance = Math.hypot(
      p.x - destination.x,
      p.y - destination.y,
      p.z - destination.z,
    );
    if (
      phase === "opening-entry" ||
      phase === "opening-tray" ||
      phase === "driving"
    )
      this.hardware.entryGate.requestOpen(true);
    if (phase === "opening-tray" || phase === "driving")
      this.hardware.gate.requestOpen(true);
    if (phase === "closing") {
      this.hardware.gate.requestOpen(false);
      this.hardware.entryGate.requestOpen(false);
    }
    if (phase === "opening-stop") this.hardware.stop.requestOpen(true);
    if (phase === "resetting") this.hardware.stop.requestOpen(false);
  }
  private clearancePose(): number[] {
    const p = this.hardware.pusher.body.translation();
    return [
      p.x,
      p.y,
      p.z,
      ...[this.hardware.gate, this.hardware.entryGate, this.hardware.stop].map(
        (gate) => gate.openness * gate.travel,
      ),
    ];
  }
  private fail(message: string): void {
    if (
      this.phase !== "idle" &&
      this.phase !== "done" &&
      this.phase !== "aborted" &&
      this.phase !== "fault"
    )
      this.failedPhase = this.phase;
    this.stoppedTarget = this.target?.body.isValid()
      ? this.target.body.translation()
      : null;
    this.fault = message;
    this.phase = "fault";
    this.awaiting = false;
    this.feed?.cancel();
    for (const gate of [
      this.hardware.gate,
      this.hardware.entryGate,
      this.hardware.stop,
    ]) {
      gate.hold();
      gate.body.setNextKinematicTranslation(gate.body.translation());
    }
    this.hardware.pusher.body.setNextKinematicTranslation(
      this.hardware.pusher.body.translation(),
    );
  }
}
