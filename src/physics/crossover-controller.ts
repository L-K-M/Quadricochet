import type RAPIER from "@dimforge/rapier3d-compat";
import { Junction, type JunctionRequest } from "../mechanisms/junction";
import { MechanismWatchdog } from "../core/mechanism-watchdog";
import { CrossoverLab } from "./crossover-lab";
import type { BallSweep } from "./meter-gate";
import { crossesDeck } from "./crossover-envelope";
import type { PlayerId } from "../core/scoring";

type Ball = { id: string; body: RAPIER.RigidBody };
type Phase =
  | "idle"
  | "preparing"
  | "staging"
  | "opening"
  | "passing"
  | "closing"
  | "aborting"
  | "fault";

/**
 * Experimental physical junction controller. Requests must describe balls already
 * contained in separate inlet pockets; upstream diversion is not implemented.
 * Call before and after each Rapier microstep with every nearby ball.
 */
export class CrossoverController {
  readonly junction = new Junction();
  readonly exits: string[] = [];
  readonly aborted: string[] = [];
  readonly allocations: { request: JunctionRequest; tiePriority: PlayerId }[] =
    [];
  readonly watch = new MechanismWatchdog();
  phase: Phase = "idle";
  fault: string | null = null;
  searchRequested = false;
  private current: JunctionRequest | null = null;
  private previous = new Map<string, { x: number; y: number; z: number }>();
  private lastWatchTick = -1;
  private progressSinceWatch = false;
  private bestForward = -Infinity;
  private lastProgressTick = 0;
  private enteredDeck = false;
  private crossedCenter = false;
  private hardwareReference:
    | {
        position: { x: number; y: number; z: number };
        rotation: { x: number; y: number; z: number; w: number };
      }[]
    | null = null;
  constructor(readonly hardware: CrossoverLab) {}
  request(request: JunctionRequest): void {
    this.junction.request(request);
  }
  /** Prepare a single fixed Rapier step; no bodies are added or removed here. */
  beforeStep(dt: number, tick: number, balls: readonly Ball[]): void {
    if (this.phase === "fault") return;
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 480 + 1e-8 ||
      new Set(balls.map((ball) => ball.id)).size !== balls.length
    ) {
      this.fail("Invalid crossover step or duplicate ball identity");
      throw new RangeError(this.fault!);
    }
    const previousPhase = this.phase;
    if (!Number.isSafeInteger(tick) || tick < 0 || tick < this.lastWatchTick) {
      this.fail("Invalid crossover tick");
      throw new RangeError(this.fault!);
    }
    if (this.phase === "idle") {
      const tiePriority = this.junction.tiePriority;
      const selected = this.junction.allocate();
      if (selected) {
        this.allocations.push({ request: { ...selected }, tiePriority });
        this.current = selected;
        const target = balls.find((ball) => ball.id === selected.ballId);
        const sx = selected.player === 1 || selected.player === 4 ? -1 : 1;
        const sz = selected.player <= 2 ? -1 : 1;
        if (!target) {
          this.fail("Reserved ball is missing");
          return;
        }
        const p = target.body.translation(),
          v = target.body.linvel();
        if (
          Math.hypot(p.x - sx * 0.16845, p.z - sz * 0.112) >= 0.012 ||
          p.y <= 0.22 ||
          p.y >= 0.26 ||
          Math.hypot(v.x, v.y, v.z) >= 0.05
        ) {
          this.fail("Reserved ball is not settled in its inlet pocket");
          return;
        }
        this.hardware.selectGuide(selected.player - 1);
        this.hardware.outlets[(selected.player + 1) % 4].requestOpen(true);
        this.phase = "preparing";
        this.watch.begin(tick);
        this.bestForward = -Infinity;
        this.lastProgressTick = tick;
        this.enteredDeck = false;
        this.crossedCenter = false;
        this.hardwareReference = null;
      }
    }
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
      this.current &&
      balls.some((ball, i) => {
        if (ball.id === this.current!.ballId) return false;
        return crossesDeck(sweeps[i]);
      })
    ) {
      this.fail("Unexpected ball entered crossover envelope");
      return;
    }
    this.previous = new Map(
      balls.map(({ id, body }) => [id, body.translation()]),
    );
    for (const gate of [...this.hardware.inlets, ...this.hardware.outlets])
      gate.step(dt, sweeps);
    this.hardware.stepGuide(dt, sweeps);
    if (!this.current) return;
    const index = this.current.player - 1,
      output = (index + 2) % 4;
    const targetIndex = balls.findIndex(
      (ball) => ball.id === this.current!.ballId,
    );
    if (
      targetIndex < 0 &&
      this.phase !== "closing" &&
      this.phase !== "aborting"
    ) {
      this.fail("Reserved ball is missing");
      return;
    }
    const pusher = this.hardware.pocketPushers[index];
    const bodies = [
      pusher.body,
      this.hardware.inlets[index].body,
      this.hardware.outlets[output].body,
      ...this.hardware.guideColliders().map((collider) => collider.parent()!),
    ];
    const poses = bodies.map((body) => ({
      position: body.translation(),
      rotation: body.rotation(),
    }));
    if (
      !this.hardwareReference ||
      poses.some((pose, i) => {
        const old = this.hardwareReference![i];
        const displacement = Math.hypot(
          pose.position.x - old.position.x,
          pose.position.y - old.position.y,
          pose.position.z - old.position.z,
        );
        const dot = Math.abs(
          pose.rotation.x * old.rotation.x +
            pose.rotation.y * old.rotation.y +
            pose.rotation.z * old.rotation.z +
            pose.rotation.w * old.rotation.w,
        );
        const angularTravel = 0.28 * Math.acos(Math.max(-1, Math.min(1, dot)));
        return displacement >= 0.001 || angularTravel >= 0.001;
      })
    ) {
      this.hardwareReference = poses;
      this.progressSinceWatch = true;
    }
    if (
      targetIndex >= 0 &&
      this.phase !== "closing" &&
      this.phase !== "aborting"
    ) {
      const target = balls[targetIndex].body.translation();
      const forward = target.x * (output === 0 || output === 3 ? -1 : 1);
      if (forward > this.bestForward + 0.001) {
        this.bestForward = forward;
        this.progressSinceWatch = true;
      }
    }
    pusher.step(dt, sweeps, targetIndex >= 0 ? sweeps[targetIndex] : undefined);
    if (
      this.phase === "preparing" &&
      this.hardware.guideReady &&
      this.hardware.outlets[output].openness > 0.999
    ) {
      pusher.stage();
      this.phase = "staging";
    } else if (this.phase === "staging" && pusher.phase === "staged") {
      this.hardware.inlets[index].requestOpen(true);
      this.phase = "opening";
    } else if (
      this.phase === "opening" &&
      this.hardware.inlets[index].openness > 0.999 &&
      this.hardware.guideReady &&
      this.hardware.outlets[output].openness > 0.999
    ) {
      pusher.drive();
      this.phase = "passing";
    } else if (this.phase === "closing" && pusher.phase === "parked") {
      // The inlet stop crosses the pusher's travel: never lower it until the
      // pusher has completely withdrawn above the track.
      this.hardware.inlets[index].requestOpen(false);
      if (
        this.hardware.inlets[index].openness < 0.001 &&
        this.hardware.outlets[output].openness < 0.001
      ) {
        this.watch.end();
        this.current = null;
        this.phase = "idle";
      }
    } else if (
      this.phase === "aborting" &&
      pusher.phase === "parked" &&
      this.hardware.guideReady &&
      this.hardware.outlets[output].openness < 0.001
    ) {
      if (!this.junction.release(this.current.ballId)) {
        this.fail("Crossover reservation mismatch");
        return;
      }
      this.aborted.push(this.current.ballId);
      this.watch.end();
      this.current = null;
      this.phase = "idle";
    }
    if (this.phase !== previousPhase) this.progressSinceWatch = true;
    if (this.current && tick !== this.lastWatchTick) {
      if (this.progressSinceWatch) this.lastProgressTick = tick;
      if (
        (this.phase === "preparing" || this.phase === "staging") &&
        tick - this.lastProgressTick >= 480
      ) {
        pusher.cancelBeforeDrive();
        this.hardware.outlets[output].requestOpen(false);
        this.phase = "aborting";
        this.progressSinceWatch = true;
      }
      const events = this.watch.advance(tick, this.progressSinceWatch);
      this.progressSinceWatch = false;
      if (events.search) this.searchRequested = true;
      if (events.recovery) this.fail("Crossover did not make progress");
    }
    this.lastWatchTick = tick;
  }
  /** Verify a directional, correctly elevated outlet crossing before releasing. */
  afterStep(balls: readonly Ball[]): void {
    if (!this.current) return;
    for (const ball of balls) {
      if (ball.id === this.current.ballId) continue;
      const from = this.previous.get(ball.id);
      if (
        from &&
        crossesDeck({ from, to: ball.body.translation(), radius: 0.0135 })
      ) {
        this.fail("Unexpected ball entered crossover envelope");
        return;
      }
    }
    if (this.phase !== "passing") return;
    const index = this.current.player - 1,
      output = (index + 2) % 4;
    const ball = balls.find(
      (candidate) => candidate.id === this.current!.ballId,
    );
    const before = this.previous.get(this.current.ballId);
    if (!ball || !before) {
      this.fail("Reserved ball is missing");
      return;
    }
    const position = ball.body.translation(),
      velocity = ball.body.linvel();
    const inletSx = index === 0 || index === 3 ? -1 : 1;
    const inletSz = index < 2 ? -1 : 1;
    const inletFrom = before.x * inletSx,
      inletTo = position.x * inletSx;
    if (!this.enteredDeck && inletFrom >= 0.15 && inletTo < 0.15) {
      const fraction = (inletFrom - 0.15) / (inletFrom - inletTo);
      const z = (before.z + (position.z - before.z) * fraction) * inletSz;
      const y = before.y + (position.y - before.y) * fraction;
      if (z < 0.07 || z > 0.15 || y < 0.2 || y > 0.29) {
        this.fail("Invalid crossover inlet crossing");
        return;
      }
      this.enteredDeck = true;
    }
    if (this.enteredDeck && inletFrom >= 0 && inletTo < 0)
      this.crossedCenter = true;
    const sx = output === 0 || output === 3 ? -1 : 1,
      sz = output < 2 ? -1 : 1;
    const from = before.x * sx,
      to = position.x * sx;
    if (from > -0.21 && to <= -0.21 && velocity.x * sx < 0) {
      this.fail("Ball exited through its inlet");
      return;
    }
    if (from > 0.29 || to < 0.29 || to <= from) return;
    if (!this.enteredDeck || !this.crossedCenter) {
      this.fail("Crossover exit lacked ordered inlet and center crossings");
      return;
    }
    const fraction = (0.29 - from) / (to - from);
    const z = (before.z + (position.z - before.z) * fraction) * sz;
    const y = before.y + (position.y - before.y) * fraction;
    if (
      Math.abs(z - 0.33) >= 0.017 ||
      y <= 0.19 ||
      y >= 0.23 ||
      velocity.x * sx <= 0
    ) {
      this.fail("Invalid crossover exit crossing");
      return;
    }
    if (!this.junction.exit(ball.id)) {
      this.fail("Crossover reservation mismatch");
      return;
    }
    this.exits.push(ball.id);
    this.hardware.outlets[output].requestOpen(false);
    this.phase = "closing";
  }
  private fail(message: string): void {
    this.fault = message;
    this.phase = "fault";
    for (const gate of [...this.hardware.inlets, ...this.hardware.outlets]) {
      gate.hold();
      gate.body.setNextKinematicTranslation(gate.body.translation());
    }
    for (const pusher of this.hardware.pocketPushers)
      pusher.body.setNextKinematicTranslation(pusher.body.translation());
    for (const collider of this.hardware.guideColliders()) {
      const body = collider.parent();
      if (body) {
        body.setNextKinematicTranslation(body.translation());
        body.setNextKinematicRotation(body.rotation());
      }
    }
  }
}
