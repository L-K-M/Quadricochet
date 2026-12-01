import { MechanismWatchdog } from "../core/mechanism-watchdog";
import { cornerFrame } from "../table/corners";
import {
  hasFiniteBallMotion,
  isCenteredBall,
  noPendingTranslation,
} from "./ball-identity";
import type { BallSweep } from "./meter-gate";
import type { OverflowBall } from "./service-overflow-pusher-lab";
import { CHUTE_OVERFLOW_STROKE } from "./service-overflow-pusher-lab";
import { ServiceOverflowLab } from "./service-overflow-lab";
import { ServiceChuteEnclosureLab } from "./service-chute-enclosure-lab";
import { ServiceTrayControllerLab } from "./service-tray-controller-lab";
import { sweptBox } from "./swept-box";

type Phase =
  | "idle"
  | "opening"
  | "driving"
  | "retracting"
  | "closing-overflow"
  | "opening-chute"
  | "serving"
  | "resetting"
  | "clearing-service"
  | "clearing-pusher"
  | "clearing-gate"
  | "clearing-walls"
  | "aborted"
  | "done"
  | "fault";

/** Laboratory-only same-body sequence. It is not an inventory transaction. */
export class ServiceChuteControllerLab {
  phase: Phase = "idle";
  fault: string | null = null;
  searchRequested = false;
  private target: OverflowBall | null = null;
  private readonly service: ServiceTrayControllerLab;
  private readonly watchdog = new MechanismWatchdog();
  private readonly microsteps: number;
  private lastTick = -1;
  private stepsThisTick = 0;
  private awaiting = false;
  private contacted = false;
  private crossed = false;
  private stableSteps = 0;
  private failedPhase: Phase | null = null;
  private reference: number[] | null = null;
  private progress = false;
  private blockedThisStep = false;
  private bestDistance = Infinity;
  private stoppedTarget: { x: number; y: number; z: number } | null = null;
  private pusherBefore = 0;
  private strokeBefore = false;
  private previousTarget: { x: number; y: number; z: number } | null = null;
  private wasProtectedAtStart = false;

  constructor(
    readonly pocket: ServiceOverflowLab,
    readonly enclosure: ServiceChuteEnclosureLab,
    protectedPockets: readonly ServiceOverflowLab[] = [],
  ) {
    if (enclosure.chute.passage.tray !== pocket.tray)
      throw new Error("Chute and overflow pocket mismatch");
    this.service = new ServiceTrayControllerLab(
      pocket.tray,
      protectedPockets,
      true,
    );
    this.microsteps = Math.round(1 / (240 * pocket.tray.world.timestep));
    if (
      ![2, 4].includes(this.microsteps) ||
      Math.abs(pocket.tray.world.timestep - 1 / (240 * this.microsteps)) > 1e-8
    )
      throw new RangeError("Unsupported chute timestep");
  }
  private get walls() {
    const chute = this.enclosure.chute;
    return [chute.outerWall, ...chute.sideWalls];
  }
  get ownsFeedLease(): boolean {
    return this.pocket.tray.feed.isOwnedBy(this.service);
  }
  private actuatorPose(): number[] {
    return [
      this.pocket.pusher.position,
      this.pocket.gate.openness,
      ...this.walls.map((wall) => wall.openness),
      this.pocket.tray.pusher.forwardPosition,
    ];
  }
  replayState() {
    return {
      phase: this.phase,
      failedPhase: this.failedPhase,
      fault: this.fault,
      searchRequested: this.searchRequested,
      targetId: this.target?.id ?? null,
      contacted: this.contacted,
      crossed: this.crossed,
      stableSteps: this.stableSteps,
      lastTick: this.lastTick,
      stepsThisTick: this.stepsThisTick,
      awaiting: this.awaiting,
      blockedThisStep: this.blockedThisStep,
      pusherBefore: this.pusherBefore,
      strokeBefore: this.strokeBefore,
      previousTarget: this.previousTarget ? { ...this.previousTarget } : null,
      wasProtectedAtStart: this.wasProtectedAtStart,
      reference: this.reference ? [...this.reference] : null,
      progress: this.progress,
      bestDistance: Number.isFinite(this.bestDistance)
        ? this.bestDistance
        : null,
      stoppedTarget: this.stoppedTarget ? { ...this.stoppedTarget } : null,
      watchdog: this.watchdog.replayState(),
      pocket: this.pocket.replayState(),
      walls: this.walls.map((wall) => wall.replayState()),
      service: this.service.replayState(),
    };
  }
  private targetStaged(): boolean {
    if (!this.target) return false;
    const p = this.target.body.translation(),
      v = this.target.body.linvel(),
      start = this.pocket.tray.ballStart;
    return (
      Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z) < 0.006 &&
      Math.hypot(v.x, v.y, v.z) < 0.05
    );
  }
  begin(ball: OverflowBall, tick: number): void {
    if (this.phase !== "idle") throw new Error("Chute controller is busy");
    if (
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      !isCenteredBall(this.pocket.tray.world, ball, true)
    )
      throw new Error("Invalid chute target");
    if (
      !this.walls.every(
        (w) => w.openness < 0.001 && noPendingTranslation(w.body),
      )
    )
      throw new Error("Chute is not closed");
    if (!this.pocket.tray.feed.claim(this.service, "service"))
      throw new Error("Shooter feed is reserved");
    try {
      // An upstream queue may already hold this exact, still-protected ball.
      // A different reservation remains exclusive and reserve() rejects it.
      this.wasProtectedAtStart = this.pocket.protects(ball);
      if (!this.wasProtectedAtStart) this.pocket.reserve(ball);
    } catch (error) {
      this.pocket.tray.feed.release(this.service);
      throw error;
    }
    this.target = { ...ball };
    this.lastTick = tick;
    this.stepsThisTick = 0;
    this.watchdog.begin(tick);
    this.reference = this.actuatorPose();
    const p = ball.body.translation(),
      destination = this.pocket.tray.ballStart;
    this.bestDistance = Math.hypot(
      p.x - destination.x,
      p.y - destination.y,
      p.z - destination.z,
    );
    this.pocket.gate.requestOpen(true);
    this.phase = "opening";
  }

  /** Abort only an unstepped start, restoring any pre-existing shelter. */
  rollbackUnsteppedStart(): void {
    if (!this.pocket.tray.feed.isOwnedBy(this.service)) return;
    if (
      this.phase !== "opening" ||
      this.awaiting ||
      !this.target ||
      this.pocket.gate.openness > 0.001 ||
      !noPendingTranslation(this.pocket.gate.body) ||
      !this.pocket.pusher.safeForGateClosure ||
      this.walls.some(
        (w) => w.openness > 0.001 || !noPendingTranslation(w.body),
      )
    )
      throw new Error("Cannot roll back a moved chute transfer");
    this.pocket.gate.requestOpen(false);
    if (this.wasProtectedAtStart) this.pocket.reserve(this.target);
    this.watchdog.end();
    this.pocket.tray.feed.release(this.service);
    this.target = null;
    this.phase = "aborted";
  }

  cancel(): void {
    if (
      this.phase !== "idle" &&
      this.phase !== "done" &&
      this.phase !== "aborted" &&
      this.phase !== "fault"
    )
      this.fail("Chute cancelled");
  }
  beforeStep(dt: number, tick: number, balls: readonly OverflowBall[]): void {
    if (
      this.phase === "idle" ||
      this.phase === "done" ||
      this.phase === "aborted" ||
      this.phase === "fault"
    )
      return;
    const world = this.pocket.tray.world;
    const clearing = this.phase.startsWith("clearing-");
    if (
      this.awaiting ||
      !Number.isFinite(dt) ||
      dt <= 0 ||
      Math.abs(dt - world.timestep) > 1e-8 ||
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1 ||
      (tick === this.lastTick && this.stepsThisTick >= this.microsteps) ||
      new Set(balls.map((b) => b.id)).size !== balls.length ||
      balls.some((ball) => !isCenteredBall(world, ball, false)) ||
      !this.target ||
      (!clearing &&
        !balls.some(
          (ball) =>
            ball.id === this.target!.id &&
            ball.body === this.target!.body &&
            ball.collider === this.target!.collider,
        )) ||
      (clearing &&
        world.getRigidBody(this.target.body.handle) === this.target.body)
    ) {
      this.fail("Invalid chute step or changed target");
      return;
    }
    const oldTick = this.lastTick;
    this.stepsThisTick = tick === oldTick ? this.stepsThisTick + 1 : 1;
    this.lastTick = tick;
    const sweeps: BallSweep[] = balls.map(({ body }) => {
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
    if (
      sweeps.some(
        (s) =>
          ![s.from.x, s.from.y, s.from.z, s.to.x, s.to.y, s.to.z].every(
            Number.isFinite,
          ),
      )
    ) {
      this.fail("Invalid chute ball motion");
      return;
    }
    this.awaiting = true;
    this.blockedThisStep = false;
    this.strokeBefore = this.phase === "driving";
    this.pusherBefore = this.pocket.pusher.position;
    this.previousTarget = !clearing ? this.target!.body.translation() : null;
    try {
      // A local striker sweep does not protect the landing tray. Reserve the
      // complete route against other balls before opening the overflow, and
      // continue monitoring predicted traffic while the chute is in use.
      // During service the nested controller performs its own traffic check.
      const frame = cornerFrame(this.pocket.tray.player);
      const side =
        this.pocket.tray.player === 1 || this.pocket.tray.player === 3 ? 1 : -1;
      const local = (p: { x: number; y: number; z: number }) => {
        const d = {
          x: p.x - frame.origin.x,
          y: p.y - frame.origin.y,
          z: p.z - frame.origin.z,
        };
        const dot = (a: typeof d) => d.x * a.x + d.y * a.y + d.z * a.z;
        return {
          x: dot(frame.inward),
          y: dot(frame.normal),
          z: side * dot(frame.right),
        };
      };
      const occupied =
        this.phase !== "serving" &&
        this.phase !== "clearing-service" &&
        balls.some((ball) => {
          if (ball.body === this.target!.body) return false;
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
            { x: 0.16, y: -0.02, z: 0.3 },
            { x: 0.36, y: 0.35, z: 0.395 },
          );
        });
      if (occupied) {
        this.blockedThisStep = true;
        this.pocket.gate.body.setNextKinematicTranslation(
          this.pocket.gate.body.translation(),
        );
        this.pocket.pusher.body.setNextKinematicTranslation(
          this.pocket.pusher.body.translation(),
        );
        for (const wall of this.walls)
          wall.body.setNextKinematicTranslation(wall.body.translation());
        return;
      }
      if (
        this.phase === "opening" ||
        this.phase === "closing-overflow" ||
        this.phase === "clearing-gate"
      )
        this.pocket.gate.step(dt, sweeps);
      else if (
        this.phase === "driving" ||
        this.phase === "retracting" ||
        this.phase === "clearing-pusher"
      )
        this.pocket.pusher.step(dt, balls);
      else if (
        this.phase === "opening-chute" ||
        this.phase === "resetting" ||
        this.phase === "clearing-walls"
      )
        for (const wall of this.walls) wall.step(dt, sweeps);
      else if (this.phase === "clearing-service")
        this.service.beforeStep(dt, tick, balls);
      else if (this.phase === "serving") {
        this.service.beforeStep(dt, tick, balls);
        // The nested controller releases its lease as it finishes. Reclaim it
        // synchronously before another controller can start during reset.
        if (
          this.service.phase === "done" &&
          !this.pocket.tray.feed.claim(this.service, "service")
        )
          throw new Error("Shooter feed lease was lost");
      }
    } catch (error) {
      this.fail(error instanceof Error ? error.message : String(error));
    }
  }
  afterStep(): void {
    if (
      this.phase === "idle" ||
      this.phase === "done" ||
      this.phase === "aborted" ||
      this.phase === "fault"
    )
      return;
    if (!this.awaiting || !this.target) {
      this.fail("Unexpected chute completion");
      return;
    }
    this.awaiting = false;
    const previous = this.phase;
    const { world } = this.pocket.tray;
    try {
      if (this.phase === "driving") {
        if (
          !this.blockedThisStep &&
          this.strokeBefore &&
          this.pocket.pusher.position > this.pusherBefore + 1e-7
        )
          world.contactPair(
            this.pocket.pusher.collider,
            this.target.collider,
            (m) => {
              for (let i = 0; i < m.numContacts(); i++)
                if (m.contactImpulse(i) > 0) this.contacted = true;
            },
          );
        // A ball already struck can coast across the boundary while traffic
        // holds the actuator. Observe that crossing without moving hardware.
        const frame = cornerFrame(this.pocket.tray.player),
          p = this.target.body.translation();
        const delta = {
          x: p.x - frame.origin.x,
          y: p.y - frame.origin.y,
          z: p.z - frame.origin.z,
        };
        const dot = (axis: typeof delta) =>
          delta.x * axis.x + delta.y * axis.y + delta.z * axis.z;
        const side =
          this.pocket.tray.player === 1 || this.pocket.tray.player === 3
            ? 1
            : -1;
        if (
          this.contacted &&
          this.previousTarget &&
          (this.previousTarget.x - frame.origin.x) * frame.inward.x +
            (this.previousTarget.y - frame.origin.y) * frame.inward.y +
            (this.previousTarget.z - frame.origin.z) * frame.inward.z <=
            0.2705 &&
          dot(frame.inward) > 0.2705 &&
          Math.abs(side * dot(frame.right) - 0.36) < 0.012 &&
          dot(frame.normal) > 0.21 &&
          dot(frame.normal) < 0.24
        )
          this.crossed = true;
      }
      if (this.blockedThisStep) {
        // Retain the current phase until the entire route is clear.
      } else if (this.phase === "clearing-service") {
        this.service.afterStep();
        if (this.service.fault)
          return this.fail(
            `Chute service clearance stopped: ${this.service.fault}`,
          );
        if (this.service.phase === "aborted") {
          if (!this.pocket.tray.feed.claim(this.service, "service"))
            throw new Error("Shooter feed lease was lost");
          this.pocket.pusher.clearAfterRemoval();
          this.watchdog.begin(this.lastTick);
          this.phase = "clearing-pusher";
        }
      } else if (
        this.phase === "clearing-pusher" &&
        this.pocket.pusher.safeForGateClosure
      ) {
        this.pocket.pusher.finish();
        this.pocket.gate.requestOpen(false);
        this.phase = "clearing-gate";
      } else if (
        this.phase === "clearing-gate" &&
        this.pocket.gate.closedForProtection
      ) {
        for (const wall of this.walls) wall.requestOpen(false);
        this.phase = "clearing-walls";
      } else if (
        this.phase === "clearing-walls" &&
        this.walls.every(
          (w) => w.openness < 0.001 && noPendingTranslation(w.body),
        )
      ) {
        this.pocket.tray.feed.release(this.service);
        this.watchdog.end();
        this.phase = "aborted";
        return;
      } else if (this.phase === "opening" && this.pocket.gate.readyForStriker) {
        this.pocket.pusher.begin(this.target, CHUTE_OVERFLOW_STROKE);
        this.phase = "driving";
      } else if (this.phase === "driving") {
        if (this.contacted && this.crossed && this.targetStaged()) {
          this.stableSteps++;
          if (this.stableSteps >= Math.ceil(0.25 / world.timestep)) {
            this.pocket.pusher.requestRetraction();
            this.phase = "retracting";
          }
        } else this.stableSteps = 0;
      } else if (
        this.phase === "retracting" &&
        this.pocket.pusher.safeForGateClosure
      ) {
        this.pocket.pusher.finish();
        this.pocket.gate.requestOpen(false);
        this.phase = "closing-overflow";
      } else if (
        this.phase === "closing-overflow" &&
        this.pocket.gate.closedForProtection
      ) {
        for (const wall of this.walls) wall.requestOpen(true);
        this.phase = "opening-chute";
      } else if (
        this.phase === "opening-chute" &&
        this.walls.every(
          (w) => w.openness > 0.999 && noPendingTranslation(w.body),
        ) &&
        this.targetStaged()
      ) {
        this.service.begin(this.target, this.lastTick);
        this.watchdog.end();
        this.phase = "serving";
      } else if (this.phase === "serving") {
        this.service.afterStep();
        if (this.service.fault) {
          this.fail(`Chute service stopped: ${this.service.fault}`);
          return;
        }
        if (this.service.phase === "done") {
          for (const wall of this.walls) wall.requestOpen(false);
          this.watchdog.begin(this.lastTick);
          this.searchRequested = false;
          this.phase = "resetting";
        }
      } else if (
        this.phase === "resetting" &&
        this.walls.every(
          (w) => w.openness < 0.001 && noPendingTranslation(w.body),
        )
      ) {
        this.pocket.tray.feed.release(this.service);
        this.watchdog.end();
        this.phase = "done";
        return;
      }
      if (this.phase !== previous) this.progress = true;
      if (this.phase === "serving" || this.phase === "clearing-service") {
        this.searchRequested = this.service.searchRequested;
        return;
      }
      if (this.phase === "driving") {
        const p = this.target.body.translation();
        const destination = this.pocket.tray.ballStart;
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
      const pose = this.actuatorPose();
      if (
        !this.reference ||
        pose.some(
          (value, index) => Math.abs(value - this.reference![index]) >= 0.001,
        )
      ) {
        this.reference = pose;
        this.progress = true;
      }
      const state = this.watchdog.replayState();
      if (this.lastTick !== state.lastTick) {
        if (this.progress) this.searchRequested = false;
        const events = this.watchdog.advance(this.lastTick, this.progress);
        this.progress = false;
        if (events.search) this.searchRequested = true;
        if (events.recovery) this.fail("Chute transfer did not make progress");
      }
    } catch (error) {
      this.fail(error instanceof Error ? error.message : String(error));
    }
  }
  private fail(reason: string): void {
    this.failedPhase = this.phase;
    this.stoppedTarget = this.target?.body.isValid()
      ? this.target.body.translation()
      : null;
    if (this.phase === "serving" || this.phase === "clearing-service")
      this.service.cancel();
    this.fault = reason;
    this.phase = "fault";
    this.awaiting = false;
    const tray = this.pocket.tray;
    for (const gate of [
      this.pocket.gate,
      ...this.walls,
      tray.gate,
      tray.entryGate,
      tray.stop,
      tray.feed.gate,
    ]) {
      gate.hold();
      gate.body.setNextKinematicTranslation(gate.body.translation());
    }
    for (const body of [
      this.pocket.pusher.body,
      this.pocket.tray.pusher.body,
      this.pocket.tray.feed.pusher.body,
    ])
      body.setNextKinematicTranslation(body.translation());
  }

  /** Keep stopped operation clocks synchronized while unrelated play continues. */
  holdFaultTick(tick: number): void {
    if (
      this.phase !== "fault" ||
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1
    )
      throw new RangeError("Invalid held chute tick");
    if (this.service.fault) {
      const childTick = this.service.replayState().lastTick;
      this.service.holdFaultTick(Math.min(tick, childTick + 1));
    }
    if (tick !== this.lastTick) this.stepsThisTick = 0;
    this.lastTick = tick;
  }

  private synchronizeServiceFault(tick: number): void {
    let childTick = this.service.replayState().lastTick;
    if (childTick > tick)
      throw new RangeError("Service clock is ahead of chute");
    // A parent can validate a step before the child receives it. Catch up
    // every faulted layer without advancing the simulation or its watchdog.
    this.service.holdFaultTick(childTick);
    while (childTick < tick) this.service.holdFaultTick(++childTick);
    this.service.holdFaultTick(tick);
  }

  /** Park guarded hardware before releasing a removed ball's feeder lease. */
  clearAfterRemoval(tick: number): void {
    if (
      this.phase !== "fault" ||
      !this.failedPhase ||
      !this.target ||
      this.pocket.tray.world.getRigidBody(this.target.body.handle) ===
        this.target.body
    )
      throw new Error("Chute target has not been removed");
    if (
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1
    )
      throw new RangeError("Invalid chute clearance tick");
    const child =
      this.failedPhase === "serving" || this.failedPhase === "clearing-service";
    if (child) {
      if (tick !== this.lastTick) this.stepsThisTick = 0;
      this.lastTick = tick;
      this.synchronizeServiceFault(tick);
      this.service.clearAfterRemoval(tick);
      this.watchdog.end();
      this.phase = "clearing-service";
    } else {
      this.pocket.pusher.clearAfterRemoval();
      this.watchdog.end();
      this.watchdog.begin(tick);
      this.phase = "clearing-pusher";
    }
    this.failedPhase = null;
    this.stoppedTarget = null;
    this.fault = null;
    this.searchRequested = false;
    this.awaiting = false;
    this.blockedThisStep = false;
    this.reference = this.actuatorPose();
    this.progress = false;
    if (tick !== this.lastTick) this.stepsThisTick = 0;
    this.lastTick = tick;
  }

  /** Resume only the same physical ball at its stopped position. */
  retry(tick: number): void {
    const phase = this.failedPhase;
    if (this.phase !== "fault" || !phase || !this.target || !this.stoppedTarget)
      throw new Error("No stopped chute transaction");
    if (
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      tick > this.lastTick + 1 ||
      !isCenteredBall(this.pocket.tray.world, this.target, true) ||
      !hasFiniteBallMotion(this.target.body)
    )
      throw new Error("Invalid chute retry");
    const p = this.target.body.translation();
    if (
      Math.hypot(
        p.x - this.stoppedTarget.x,
        p.y - this.stoppedTarget.y,
        p.z - this.stoppedTarget.z,
      ) > 0.0001
    )
      throw new Error("Chute target moved while stopped");
    if (
      (phase === "driving" || phase === "retracting") &&
      (this.pocket.gate.openness < 0.999 ||
        !noPendingTranslation(this.pocket.gate.body))
    )
      throw new Error("Overflow gate is not safely open for retry");
    if (phase === "serving") {
      if (tick !== this.lastTick) this.stepsThisTick = 0;
      this.lastTick = tick;
      this.synchronizeServiceFault(tick);
      this.service.retry(tick);
    } else {
      this.watchdog.end();
      this.watchdog.begin(tick);
    }
    if (phase === "opening" || phase === "driving" || phase === "retracting")
      this.pocket.gate.requestOpen(true);
    if (phase === "closing-overflow") this.pocket.gate.requestOpen(false);
    if (phase === "opening-chute" || phase === "resetting")
      for (const wall of this.walls)
        wall.requestOpen(phase === "opening-chute");
    this.phase = phase;
    this.failedPhase = null;
    this.stoppedTarget = null;
    this.fault = null;
    this.searchRequested = false;
    this.awaiting = false;
    this.blockedThisStep = false;
    this.reference = this.actuatorPose();
    this.progress = false;
    if (tick !== this.lastTick) this.stepsThisTick = 0;
    this.lastTick = tick;
  }
}
