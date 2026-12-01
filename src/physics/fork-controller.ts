import type RAPIER from "@dimforge/rapier3d-compat";
import { ForkLab } from "./fork-lab";
import { CenteringJaws } from "./centering-jaws";
import type { BallSweep } from "./meter-gate";
import { sweptBox } from "./swept-box";
import { MechanismWatchdog } from "../core/mechanism-watchdog";

type Ball = { id: string; body: RAPIER.RigidBody };
type Phase =
  | "idle"
  | "orienting"
  | "centering"
  | "clearing"
  | "staging"
  | "opening"
  | "passing"
  | "resetting"
  | "lowering"
  | "closing"
  | "finishing"
  | "done"
  | "fault";

/** Controls the isolated fork after a single ball has been physically held in its pocket. */
export class ForkController {
  phase: Phase = "idle";
  fault: string | null = null;
  searchRequested = false;
  exit: { x: number; y: number; z: number; dividerZ: number } | null = null;
  readonly watch = new MechanismWatchdog();
  private target: string | null = null;
  private side: -1 | 1 = 1;
  private aim = { x: 0, z: 0 };
  private previous: { x: number; y: number; z: number } | null = null;
  private previousBalls = new Map<
    string,
    { x: number; y: number; z: number }
  >();
  private crossed = false;
  private watching = false;
  private lastTick = -1;
  private tickDuration = 0;
  private progressSinceWatch = false;
  private bestForward = -Infinity;
  private bestSpinSurfaceSpeed: number | null = null;
  private awaitingAfter = false;
  private hardwareReference:
    | {
        position: { x: number; y: number; z: number };
        rotation: { x: number; y: number; z: number; w: number };
      }[]
    | null = null;
  constructor(readonly hardware: ForkLab) {}
  begin(ball: Ball, side: -1 | 1): void {
    if (this.phase !== "idle" && this.phase !== "done")
      throw new Error("Fork is busy");
    if (!ball.id || (side !== -1 && side !== 1))
      throw new RangeError("Invalid fork request");
    const position = this.hardware.frame.toLocal(ball.body.translation()),
      velocity = this.hardware.frame.vectorToLocal(ball.body.linvel());
    if (
      position.x < -0.075 ||
      position.x > -0.058 ||
      Math.abs(position.z) > 0.011 ||
      position.y < this.hardware.floorHeight(position.x) ||
      position.y > this.hardware.floorHeight(position.x) + 0.04 ||
      Math.hypot(velocity.x, velocity.y, velocity.z) > 0.05 ||
      this.hardware.upstream.openness > 0.001 ||
      this.hardware.staging.openness > 0.001 ||
      this.hardware.outlet.openness > 0.001 ||
      this.hardware.jaws.phase !== "open" ||
      !this.hardware.striker.centered
    )
      throw new Error("Ball is not safely held in the fork pocket");
    this.hardware.claimFork(ball.id);
    this.target = ball.id;
    this.side = side;
    this.aim = { x: position.x, z: position.z };
    this.crossed = false;
    this.exit = null;
    this.previous = null;
    this.searchRequested = false;
    this.watching = false;
    this.lastTick = -1;
    this.tickDuration = 0;
    this.progressSinceWatch = false;
    this.bestForward = -Infinity;
    this.bestSpinSurfaceSpeed = null;
    this.hardwareReference = null;
    this.awaitingAfter = false;
    this.hardware.jaws.close();
    this.hardware.divider.requestOpen(side === -1);
    this.phase = "centering";
  }
  beforeStep(dt: number, tick: number, balls: readonly Ball[]): void {
    if (
      this.phase === "idle" ||
      this.phase === "done" ||
      this.phase === "fault"
    )
      return;
    if (this.awaitingAfter) {
      this.fail("Fork step missing afterStep");
      throw new Error(this.fault!);
    }
    this.awaitingAfter = true;
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 480 + 1e-8 ||
      Math.abs(dt - this.hardware.world.timestep) > 1e-10 ||
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      tick < this.lastTick ||
      (tick === this.lastTick ? this.tickDuration : 0) + dt > 1 / 240 + 1e-8 ||
      new Set(balls.map((b) => b.id)).size !== balls.length
    ) {
      this.fail("Invalid fork step or duplicate ball identity");
      throw new RangeError(this.fault!);
    }
    this.tickDuration = (tick === this.lastTick ? this.tickDuration : 0) + dt;
    const beforePhase = this.phase;
    if (!this.watching) {
      this.watch.begin(tick);
      this.watching = true;
    }
    const target = balls.findIndex((ball) => ball.id === this.target);
    if (target < 0 && !this.crossed) {
      this.fail("Held fork ball is missing");
      return;
    }
    // A held ball must remain solver-active while the fork moves around it.
    // Waking changes neither its pose nor its velocity and is restricted to
    // the reserved target, before the physical sweep is sampled.
    if (target >= 0 && !this.crossed && balls[target].body.isSleeping())
      balls[target].body.wakeUp();
    const poses = [
      this.hardware.striker.body,
      this.hardware.upstream.body,
      this.hardware.staging.body,
      this.hardware.outlet.body,
      this.hardware.divider.body,
      ...this.hardware.jaws.bodies,
    ].map((body) => ({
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
        return (
          displacement >= 0.001 ||
          0.03 * Math.acos(Math.max(-1, Math.min(1, dot))) >= 0.001
        );
      })
    ) {
      this.hardwareReference = poses;
      this.progressSinceWatch = true;
    }
    if (target >= 0 && !this.crossed) {
      const forward = this.hardware.frame.toLocal(
        balls[target].body.translation(),
      ).x;
      if (forward > this.bestForward + 0.001) {
        this.bestForward = forward;
        this.progressSinceWatch = true;
      }
      if (this.phase === "centering" && this.hardware.jaws.phase === "closed") {
        const spin = balls[target].body.angvel();
        const speed = Math.hypot(spin.x, spin.y, spin.z) * 0.0135;
        if (this.bestSpinSurfaceSpeed === null)
          this.bestSpinSurfaceSpeed = speed;
        else if (this.bestSpinSurfaceSpeed - speed >= 0.001) {
          this.bestSpinSurfaceSpeed = speed;
          this.progressSinceWatch = true;
        }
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
    const localSweeps = sweeps.map((sweep) => ({
      ...sweep,
      from: this.hardware.frame.toLocal(sweep.from),
      to: this.hardware.frame.toLocal(sweep.to),
    }));
    this.previousBalls = new Map(
      balls.map(({ id, body }) => [
        id,
        this.hardware.frame.toLocal(body.translation()),
      ]),
    );
    this.previous =
      target >= 0
        ? this.hardware.frame.toLocal(balls[target].body.translation())
        : null;
    let predictedIntrusion = false;
    for (let i = 0; i < balls.length; i++) {
      if (
        (balls[i].id !== this.target || this.crossed) &&
        sweptBox(
          { ...localSweeps[i], to: localSweeps[i].from },
          { x: -0.15, y: 0, z: -0.025 },
          { x: -0.045, y: 0.105, z: 0.025 },
        )
      ) {
        this.fail("Unexpected ball entered fork pocket");
        return;
      }
      if (
        (balls[i].id !== this.target || this.crossed) &&
        sweptBox(
          localSweeps[i],
          { x: -0.15, y: 0, z: -0.025 },
          { x: -0.045, y: 0.105, z: 0.025 },
        )
      )
        predictedIntrusion = true;
    }
    if (predictedIntrusion) {
      this.freezeHardware();
      if (this.watching && this.lastTick >= 0 && tick !== this.lastTick) {
        const events = this.watch.advance(tick - 1, this.progressSinceWatch);
        this.progressSinceWatch = false;
        if (events.search) this.searchRequested = true;
        if (events.recovery) this.fail("Fork did not make progress");
      }
      this.lastTick = tick;
      return;
    }
    this.hardware.upstream.requestOpen(false);
    this.hardware.staging.requestOpen(false);
    for (const gate of [
      this.hardware.upstream,
      this.hardware.staging,
      this.hardware.outlet,
      this.hardware.divider,
    ])
      gate.step(dt, sweeps);
    if (this.hardware.jaws instanceof CenteringJaws) {
      const spin =
        target >= 0 ? balls[target].body.angvel() : { x: 0, y: 0, z: 0 };
      this.hardware.jaws.setSpinBrake(
        this.phase === "centering" && Math.abs(spin.y) * 0.0135 > 0.005,
      );
    }
    this.hardware.jaws.step(
      dt,
      sweeps,
      target >= 0 ? sweeps[target] : undefined,
    );
    this.hardware.striker.step(
      dt,
      sweeps,
      target >= 0 ? sweeps[target] : undefined,
    );
    if (
      this.hardware.upstream.openness > 0.001 ||
      this.hardware.staging.openness > 0.001
    ) {
      this.fail("Fork upstream stop is open");
      return;
    }
    if (this.phase === "centering" && this.hardware.jaws.phase === "closed") {
      const body = balls[target].body,
        velocity = body.linvel(),
        spin = body.angvel();
      if (
        (!(this.hardware.jaws instanceof CenteringJaws) ||
          this.hardware.jaws.brakeSettled) &&
        Math.hypot(velocity.x, velocity.y, velocity.z) < 0.003 &&
        Math.hypot(spin.x, spin.z) * 0.0135 < 0.003 &&
        Math.abs(spin.y) * 0.0135 < 0.005
      ) {
        this.hardware.jaws.lift();
        this.phase = "clearing";
      }
    } else if (
      this.phase === "clearing" &&
      this.hardware.jaws.phase === "raised" &&
      (this.side === -1
        ? this.hardware.divider.openness > 0.999
        : this.hardware.divider.openness < 0.001)
    ) {
      if (target < 0) {
        this.fail("Held fork ball is missing");
        return;
      }
      const body = balls[target].body,
        position = this.hardware.frame.toLocal(body.translation()),
        velocity = body.linvel();
      if (Math.hypot(velocity.x, velocity.y, velocity.z) <= 0.01) {
        if (
          position.x < -0.075 ||
          position.x > -0.058 ||
          Math.abs(position.z) > 0.004
        ) {
          this.fail("Ball left fork centering region");
          return;
        }
        this.aim = { x: position.x, z: position.z };
        this.hardware.striker.select(this.side, this.aim);
        this.phase = "orienting";
      }
    } else if (
      this.phase === "orienting" &&
      this.hardware.striker.phase === "parked"
    ) {
      this.hardware.striker.stage();
      this.phase = "staging";
    } else if (
      this.phase === "staging" &&
      this.hardware.striker.phase === "staged"
    ) {
      this.hardware.outlet.requestOpen(true);
      this.phase = "opening";
    } else if (
      this.phase === "opening" &&
      this.hardware.outlet.openness > 0.999
    ) {
      const position = this.hardware.frame.toLocal(
        balls[target].body.translation(),
      );
      if (
        Math.hypot(position.x - this.aim.x, position.z - this.aim.z) > 0.004
      ) {
        this.fail("Held ball moved out of striker alignment");
        return;
      }
      this.hardware.striker.drive();
      this.phase = "passing";
    } else if (
      this.phase === "passing" &&
      this.crossed &&
      this.hardware.striker.phase === "parked"
    ) {
      this.hardware.outlet.requestOpen(false);
      this.hardware.striker.center();
      this.phase = "resetting";
    } else if (this.phase === "resetting" && this.hardware.striker.centered) {
      this.hardware.jaws.lower();
      this.phase = "lowering";
    } else if (
      this.phase === "lowering" &&
      this.hardware.jaws.phase === "closed"
    ) {
      this.hardware.jaws.open();
      this.phase = "closing";
    } else if (
      this.phase === "closing" &&
      this.hardware.outlet.openness < 0.001 &&
      this.hardware.jaws.phase === "open"
    ) {
      this.phase = "finishing";
    }
    if (this.phase !== beforePhase) this.progressSinceWatch = true;
    if (this.watching && this.lastTick >= 0 && tick !== this.lastTick) {
      const events = this.watch.advance(tick - 1, this.progressSinceWatch);
      this.progressSinceWatch = false;
      if (events.search) this.searchRequested = true;
      if (events.recovery) this.fail("Fork did not make progress");
    }
    this.lastTick = tick;
  }
  afterStep(balls: readonly Ball[]): void {
    if (
      this.phase === "idle" ||
      this.phase === "done" ||
      this.phase === "fault"
    )
      return;
    if (!this.awaitingAfter) {
      this.fail("Fork afterStep without beforeStep");
      throw new Error(this.fault!);
    }
    this.awaitingAfter = false;
    for (const ball of balls) {
      if (ball.id === this.target && !this.crossed) continue;
      const from = this.previousBalls.get(ball.id);
      if (
        from &&
        sweptBox(
          {
            from,
            to: this.hardware.frame.toLocal(ball.body.translation()),
            radius: 0.0135,
          },
          { x: -0.15, y: 0, z: -0.025 },
          { x: -0.045, y: 0.105, z: 0.025 },
        )
      ) {
        this.fail("Unexpected ball entered fork pocket");
        return;
      }
    }
    if (this.phase === "finishing") {
      this.phase = "done";
      this.hardware.releaseFork(this.target!);
      this.watch.end();
      this.watching = false;
      return;
    }
    if (this.phase !== "passing" || this.crossed || !this.previous) return;
    const ball = balls.find((candidate) => candidate.id === this.target);
    if (!ball) {
      this.fail("Held fork ball is missing");
      return;
    }
    const p = this.hardware.frame.toLocal(ball.body.translation()),
      v = this.hardware.frame.vectorToLocal(ball.body.linvel());
    const exitX = this.hardware.geometry.exit;
    if (this.previous.x > exitX || p.x < exitX || p.x <= this.previous.x)
      return;
    const fraction = (exitX - this.previous.x) / (p.x - this.previous.x),
      z = this.previous.z + (p.z - this.previous.z) * fraction,
      y = this.previous.y + (p.y - this.previous.y) * fraction;
    const floor = this.hardware.floorHeight(exitX);
    const dividerZ = 0;
    if (
      (z - dividerZ) * this.side < 0.016 ||
      Math.abs(z) >= this.hardware.geometry.exitLimit ||
      y <= floor ||
      y >= floor + 0.06 ||
      v.x <= 0
    ) {
      this.fail("Invalid fork branch crossing");
      return;
    }
    this.crossed = true;
    this.exit = { x: exitX, y, z, dividerZ };
  }
  private fail(message: string): void {
    this.phase = "fault";
    this.fault = message;
    for (const gate of [
      this.hardware.upstream,
      this.hardware.staging,
      this.hardware.outlet,
      this.hardware.divider,
    ])
      gate.hold();
    this.freezeHardware();
  }
  private freezeHardware(): void {
    if ("holdMotors" in this.hardware.jaws) this.hardware.jaws.holdMotors();
    for (const gate of [
      this.hardware.upstream,
      this.hardware.staging,
      this.hardware.outlet,
      this.hardware.divider,
    ]) {
      gate.body.setNextKinematicTranslation(gate.body.translation());
      gate.body.setNextKinematicRotation(gate.body.rotation());
    }
    for (const jaw of this.hardware.jaws.bodies) {
      jaw.setNextKinematicTranslation(jaw.translation());
      jaw.setNextKinematicRotation(jaw.rotation());
    }
    const body = this.hardware.striker.body;
    body.setNextKinematicTranslation(body.translation());
    body.setNextKinematicRotation(body.rotation());
  }
}
