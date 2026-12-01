import RAPIER from "@dimforge/rapier3d-compat";
import { MeterGate, type BallSweep } from "./meter-gate";
import { LinearPusher } from "./linear-pusher";
import { MechanismWatchdog } from "../core/mechanism-watchdog";

interface CupBall {
  id: string;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}

/** Laboratory cup and physically actuated ejector; capture routing and inventory are separate. */
export class LockCup {
  readonly floor: RAPIER.Collider;
  readonly walls: RAPIER.Collider[];
  readonly gate: MeterGate;
  readonly pusher: LinearPusher;
  private target: string | null = null;
  private fired = false;
  private lastX: number | null = null;
  private readonly watchdog = new MechanismWatchdog();
  private watching = false;
  private progress = { gate: 0, pusher: 0, x: 0 };
  readonly watchdogLog: {
    tick: number;
    kind: "retry" | "search" | "recovery";
  }[] = [];
  recoveryRequested = false;
  get busy(): boolean {
    return (
      this.target !== null ||
      this.gate.openness > 0.001 ||
      this.pusher.position > 0.001
    );
  }
  constructor(
    world: RAPIER.World,
    readonly origin: { x: number; y: number; z: number },
  ) {
    const fixed = (
      hx: number,
      hy: number,
      hz: number,
      x: number,
      y: number,
      z: number,
    ) =>
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(origin.x + x, origin.y + y, origin.z + z)
          .setFriction(0.1),
      );
    this.floor = fixed(0.09, 0.005, 0.045, 0.035, -0.005, 0);
    this.walls = [
      fixed(0.005, 0.025, 0.045, -0.05, 0.025, 0),
      fixed(0.075, 0.025, 0.005, 0.015, 0.025, -0.05),
      fixed(0.075, 0.025, 0.005, 0.015, 0.025, 0.05),
    ];
    this.gate = new MeterGate(
      world,
      { x: origin.x + 0.045, y: origin.y + 0.025, z: origin.z },
      { x: 0, y: 0, z: 0, w: 1 },
      { x: 0.005, y: 0.025, z: 0.045 },
      -0.09,
      0.1,
    );
    this.pusher = new LinearPusher(
      world,
      { x: origin.x - 0.055, y: origin.y + 0.022, z: origin.z },
      0.19,
      1.8,
    );
  }
  requestEjection(ballId: string): void {
    if (!ballId || this.busy)
      throw new Error("Ejector already busy or invalid ball");
    this.target = ballId;
    this.fired = false;
    this.lastX = null;
    this.recoveryRequested = false;
  }
  /** Call once per physics microstep with all nearby bodies. */
  step(tick: number, dt: number, balls: readonly CupBall[]): boolean {
    if (!Number.isSafeInteger(tick) || tick < 0)
      throw new RangeError("Invalid tick");
    const ball = this.target
      ? balls.find((b) => b.id === this.target)
      : undefined;
    if (this.target && !this.watching) {
      this.watchdog.begin(tick);
      this.watching = true;
      this.progress = {
        gate: this.gate.openness,
        pusher: this.pusher.position,
        x: ball?.body.translation().x ?? this.origin.x,
      };
    }
    if (this.watching) {
      const gate = this.gate.openness,
        pusher = this.pusher.position,
        x = ball?.body.translation().x ?? this.progress.x;
      const advanced =
        Math.abs(gate - this.progress.gate) >= 0.02 ||
        Math.abs(pusher - this.progress.pusher) >= 0.005 ||
        (this.fired && x - this.progress.x >= 0.005);
      if (advanced) this.progress = { gate, pusher, x };
      const events = this.watchdog.advance(tick, advanced);
      for (const kind of ["retry", "search", "recovery"] as const)
        if (events[kind]) this.watchdogLog.push({ tick, kind });
      if (events.recovery) this.recoveryRequested = true;
    }
    if (this.recoveryRequested) {
      this.gate.hold();
      this.gate.step(dt, []);
      this.pusher.step(dt, true);
      return false;
    }
    const safe = balls.every((other) => {
      if (other.id === this.target) return true;
      const q = other.body.translation(),
        v = other.body.linvel(),
        horizon = 0.12;
      const overlaps = (a: number, b: number, min: number, max: number) =>
        Math.max(a, b) >= min && Math.min(a, b) <= max;
      return !(
        overlaps(
          q.x,
          q.x + v.x * horizon,
          this.origin.x - 0.025,
          this.origin.x + 0.215,
        ) &&
        overlaps(
          q.z,
          q.z + v.z * horizon,
          this.origin.z - 0.095,
          this.origin.z + 0.095,
        ) &&
        overlaps(
          q.y,
          q.y + v.y * horizon,
          this.origin.y - 0.045,
          this.origin.y + 0.115,
        )
      );
    });
    if (this.target && !this.fired) this.gate.requestOpen(!!ball && safe);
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
    this.gate.step(dt, sweeps);
    if (!this.target) {
      this.pusher.requestExtended(false);
      this.pusher.step(
        dt,
        balls.some(({ body }) => {
          const p = body.translation();
          return (
            p.x > this.origin.x - 0.075 &&
            p.x < this.origin.x + 0.15 &&
            Math.abs(p.z - this.origin.z) < 0.08 &&
            p.y > this.origin.y - 0.02 &&
            p.y < this.origin.y + 0.07
          );
        }),
      );
      if (this.watching && !this.busy) {
        this.watchdog.end();
        this.watching = false;
      }
      return false;
    }
    if (!ball) {
      this.pusher.step(dt, true);
      return false;
    }
    const p = ball.body.translation();
    if (this.fired) {
      this.pusher.step(dt, !safe);
      if (
        this.lastX !== null &&
        this.lastX <= this.origin.x + 0.14 &&
        p.x > this.origin.x + 0.14 &&
        ball.body.linvel().x > 0
      ) {
        this.target = null;
        this.gate.requestOpen(false);
      }
      this.lastX = p.x;
      return false;
    }
    if (this.gate.openness < 0.999) return false;
    if (
      p.x < this.origin.x - 0.035 ||
      p.x > this.origin.x + 0.03 ||
      Math.abs(p.z - this.origin.z) > 0.025 ||
      p.y < this.origin.y ||
      p.y > this.origin.y + 0.04
    )
      return false;
    if (!safe) return false;
    this.fired = true;
    this.lastX = p.x;
    this.pusher.requestExtended(true);
    this.pusher.step(dt, false);
    return this.fired;
  }
}
