import type RAPIER from "@dimforge/rapier3d-compat";
import type { BallSweep } from "./meter-gate";
import { ForkLab } from "./fork-lab";
import { MechanismWatchdog } from "../core/mechanism-watchdog";
import { sweptBox } from "./swept-box";

/** An isolated physical feed from the staging pocket into the fork pocket.
 * The rear stop remains shut; callers must provide a separate safe inlet and bypass.
 */
export class ForkFeeder {
  phase:
    | "idle"
    | "opening"
    | "releasing"
    | "feeding"
    | "closing"
    | "settling"
    | "ready"
    | "fault" = "idle";
  fault: string | null = null;
  searchRequested = false;
  private readonly watch = new MechanismWatchdog();
  private target: string | null = null;
  private lastTick = -1;
  private bestForward = -Infinity;
  private gateReference = 0;
  private progressSinceWatch = false;
  constructor(readonly hardware: ForkLab) {}
  begin(ball: { id: string; body: RAPIER.RigidBody }, tick: number): void {
    if (this.phase === "ready" && !this.hardware.pocketBusy)
      this.phase = "idle";
    if (this.phase !== "idle") throw new Error("Feeder is busy");
    const p = this.hardware.frame.toLocal(ball.body.translation());
    const v = ball.body.linvel();
    if (
      !ball.id ||
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      p.x < -0.32 ||
      p.x > -0.225 ||
      Math.abs(p.z) > 0.01 ||
      p.y < this.hardware.floorHeight(p.x) ||
      p.y > this.hardware.floorHeight(p.x) + 0.04 ||
      Math.hypot(v.x, v.y, v.z) > 0.05 ||
      this.hardware.rear.openness > 0.001 ||
      this.hardware.staging.openness > 0.001 ||
      this.hardware.upstream.openness > 0.001 ||
      this.hardware.outlet.openness > 0.001
    )
      throw new Error("Ball is not safely staged");
    this.hardware.claimFeeder(ball.id);
    this.target = ball.id;
    this.watch.begin(tick);
    this.searchRequested = false;
    this.progressSinceWatch = false;
    this.bestForward = p.x;
    this.gateReference = 0;
    this.lastTick = tick;
    this.hardware.rear.requestOpen(false);
    this.hardware.staging.requestOpen(false);
    this.hardware.upstream.requestOpen(true);
    this.phase = "opening";
  }
  step(
    dt: number,
    tick: number,
    balls: readonly { id: string; body: RAPIER.RigidBody }[],
  ): void {
    if (
      this.phase === "idle" ||
      this.phase === "ready" ||
      this.phase === "fault"
    )
      return;
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 480 + 1e-8 ||
      !Number.isSafeInteger(tick) ||
      tick < this.lastTick ||
      new Set(balls.map((b) => b.id)).size !== balls.length
    ) {
      this.fail("Invalid feeder step");
      throw new RangeError(this.fault!);
    }
    const target = balls.find((ball) => ball.id === this.target);
    if (!target) {
      this.fail("Staged ball is missing");
      return;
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
    for (let i = 0; i < balls.length; i++) {
      if (balls[i].id === this.target) continue;
      const sweep = sweeps[i];
      if (
        sweptBox(
          {
            from: this.hardware.frame.toLocal(sweep.from),
            to: this.hardware.frame.toLocal(sweep.to),
            radius: sweep.radius,
          },
          { x: -0.3, y: -0.02, z: -0.04 },
          { x: -0.045, y: 0.13, z: 0.04 },
        )
      ) {
        this.fail("Unexpected ball entered feeder staging");
        return;
      }
    }
    this.hardware.rear.step(dt, sweeps);
    this.hardware.staging.step(dt, sweeps);
    this.hardware.upstream.step(dt, sweeps);
    if (this.hardware.rear.openness > 0.001) {
      this.fail("Feeder rear stop is open");
      return;
    }
    const p = this.hardware.frame.toLocal(target.body.translation());
    const v = target.body.linvel();
    if (this.phase === "opening" && this.hardware.upstream.openness > 0.999) {
      this.hardware.staging.requestOpen(true);
      this.phase = "releasing";
    }
    if (this.phase === "releasing" && this.hardware.staging.openness > 0.999)
      this.phase = "feeding";
    if (
      (this.phase === "releasing" ||
        this.phase === "feeding" ||
        this.phase === "closing" ||
        this.phase === "settling") &&
      p.x > -0.18
    )
      this.hardware.staging.requestOpen(false);
    if (this.phase === "feeding" && p.x > -0.12) {
      this.hardware.upstream.requestOpen(false);
      this.phase = "closing";
    }
    if (
      this.phase === "closing" &&
      this.hardware.upstream.openness < 0.001 &&
      p.x < -0.1325
    ) {
      this.fail("Fork stop closed ahead of the staged ball");
      return;
    }
    if (this.phase === "closing" && this.hardware.upstream.openness < 0.001)
      this.phase = "settling";
    if (
      this.phase === "settling" &&
      this.hardware.staging.openness < 0.001 &&
      p.x >= -0.075 &&
      p.x <= -0.058 &&
      Math.abs(p.z) <= 0.011 &&
      p.y >= this.hardware.floorHeight(p.x) &&
      p.y <= this.hardware.floorHeight(p.x) + 0.04 &&
      Math.hypot(v.x, v.y, v.z) < 0.01
    ) {
      this.hardware.markFeedReady(target.id);
      this.phase = "ready";
      this.watch.end();
      return;
    }
    const gate =
      this.hardware.upstream.openness + this.hardware.staging.openness;
    const progressed =
      p.x > this.bestForward + 0.001 ||
      Math.abs(gate - this.gateReference) > 0.01;
    if (p.x > this.bestForward + 0.001) this.bestForward = p.x;
    if (Math.abs(gate - this.gateReference) > 0.01) this.gateReference = gate;
    this.progressSinceWatch ||= progressed;
    if (tick !== this.lastTick) {
      const event = this.watch.advance(tick - 1, this.progressSinceWatch);
      this.progressSinceWatch = false;
      if (event.search) this.searchRequested = true;
      if (event.recovery) this.fail("Fork feed did not make progress");
    }
    this.lastTick = tick;
  }
  private fail(message: string): void {
    this.fault = message;
    this.phase = "fault";
    for (const gate of [
      this.hardware.rear,
      this.hardware.staging,
      this.hardware.upstream,
    ]) {
      gate.hold();
      gate.body.setNextKinematicTranslation(gate.body.translation());
      gate.body.setNextKinematicRotation(gate.body.rotation());
    }
  }
}
