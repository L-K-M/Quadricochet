import RAPIER from "@dimforge/rapier3d-compat";
import type { BallSweep } from "./meter-gate";
import { replayBody } from "./replay-body";

type Point = { x: number; y: number; z: number };
type Phase =
  "parked" | "staging" | "staged" | "driving" | "retracting" | "parking";

/** A two-axis physical plate; callers protect its complete swept envelope. */
export class PocketPusher {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private readonly parked: Point;
  private readonly staged: Point;
  private readonly nominalStaged: Point;
  private readonly driven: Point;
  private readonly forward: { x: number; z: number };
  private readonly side: { x: number; z: number };
  private readonly halfWidth: number;
  private readonly driveSpeed: number;
  private holding: Point;
  private readonly nominalHolding: Point;
  private stagingSetback = 0;
  private phaseValue: Phase = "parked";
  constructor(
    world: RAPIER.World,
    holding: Point,
    forward: { x: number; z: number },
    parkSide: -1 | 1 = -1,
    options: {
      parkAbove?: boolean;
      halfWidth?: number;
      stroke?: number;
      driveSpeed?: number;
    } = {},
  ) {
    const length = Math.hypot(forward.x, forward.z);
    if (
      ![holding.x, holding.y, holding.z, forward.x, forward.z].every(
        Number.isFinite,
      ) ||
      length === 0 ||
      !Number.isFinite(options.halfWidth ?? 0.024) ||
      (options.halfWidth ?? 0.024) <= 0 ||
      !Number.isFinite(options.stroke ?? 0.18) ||
      (options.stroke ?? 0.18) <= 0 ||
      !Number.isFinite(options.driveSpeed ?? 2) ||
      (options.driveSpeed ?? 2) <= 0
    )
      throw new RangeError("Invalid pusher geometry");
    const f = { x: forward.x / length, z: forward.z / length },
      side = { x: -f.z, z: f.x };
    this.forward = f;
    this.side = side;
    this.holding = { ...holding };
    this.nominalHolding = { ...holding };
    this.halfWidth = options.halfWidth ?? 0.024;
    this.driveSpeed = options.driveSpeed ?? 2;
    this.staged = {
      x: holding.x - f.x * 0.03,
      y: holding.y,
      z: holding.z - f.z * 0.03,
    };
    this.nominalStaged = { ...this.staged };
    this.parked = {
      x: this.staged.x + (options.parkAbove ? 0 : side.x * 0.09 * parkSide),
      y: holding.y + (options.parkAbove ? 0.08 : 0),
      z: this.staged.z + (options.parkAbove ? 0 : side.z * 0.09 * parkSide),
    };
    this.driven = {
      x: this.staged.x + f.x * (options.stroke ?? 0.18),
      y: holding.y,
      z: this.staged.z + f.z * (options.stroke ?? 0.18),
    };
    const angle = -Math.atan2(f.z, f.x);
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(this.parked.x, this.parked.y, this.parked.z)
        .setRotation({
          x: 0,
          y: Math.sin(angle / 2),
          z: 0,
          w: Math.cos(angle / 2),
        }),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.004, 0.015, this.halfWidth),
      this.body,
    );
  }
  get phase(): Phase {
    return this.phaseValue;
  }
  get forwardPosition(): number {
    const p = this.body.translation();
    return p.x * this.forward.x + p.z * this.forward.z;
  }
  replayState() {
    const point = (value: Point): Point => ({
      x: value.x,
      y: value.y,
      z: value.z,
    });
    return {
      phase: this.phaseValue,
      holding: point(this.holding),
      parked: point(this.parked),
      staged: point(this.staged),
      driven: point(this.driven),
      stagingSetback: this.stagingSetback,
      body: replayBody(this.body),
    };
  }
  /** Select a nearby held-ball position while parked; staging moves the plate physically. */
  align(holding: Point): void {
    if (this.phaseValue !== "parked") throw new Error("Pusher is busy");
    if (
      ![holding.x, holding.y, holding.z].every(Number.isFinite) ||
      Math.abs(holding.y - this.holding.y) > 1e-9 ||
      Math.hypot(
        holding.x - this.nominalHolding.x,
        holding.z - this.nominalHolding.z,
      ) > 0.012
    )
      throw new RangeError("Invalid pusher alignment");
    const dx = holding.x - this.holding.x,
      dz = holding.z - this.holding.z;
    for (const pose of [
      this.parked,
      this.staged,
      this.nominalStaged,
      this.driven,
    ]) {
      pose.x += dx;
      pose.z += dz;
    }
    this.holding = { ...holding };
  }
  /** Configure a parked feeder's lowering pose without changing its endpoint. */
  prepareStaging(ball: Point, adaptive: boolean): void {
    if (this.phaseValue !== "parked") throw new Error("Pusher is busy");
    if (![ball.x, ball.y, ball.z].every(Number.isFinite))
      throw new RangeError("Invalid staging ball position");
    const nominal = this.nominalStaged;
    const gap =
      (ball.x - nominal.x) * this.forward.x +
      (ball.z - nominal.z) * this.forward.z;
    const setback =
      adaptive && gap < 0.0255 ? Math.min(0.0065, 0.0295 - gap) : 0;
    this.staged.x = nominal.x - this.forward.x * setback;
    this.staged.z = nominal.z - this.forward.z * setback;
    this.stagingSetback = setback;
  }
  stage(): void {
    if (this.phaseValue !== "parked") throw new Error("Pusher is busy");
    this.phaseValue = "staging";
  }
  drive(): void {
    if (this.phaseValue !== "staged") throw new Error("Pusher is not staged");
    this.phaseValue = "driving";
  }
  /** Only an uncommitted plate may withdraw without completing a drive. */
  cancelBeforeDrive(): void {
    if (this.phaseValue === "parked") return;
    if (this.phaseValue !== "staging" && this.phaseValue !== "staged")
      throw new Error("Cannot cancel a committed pusher stroke");
    this.phaseValue = "parking";
  }
  /** Begin a guarded withdrawal after the reserved ball has been removed. */
  withdrawAfterRemoval(): void {
    if (this.phaseValue === "driving") this.phaseValue = "retracting";
    else if (this.phaseValue === "staging" || this.phaseValue === "staged")
      this.phaseValue = "parking";
  }
  /**
   * Call with every nearby ball's current and predicted centre. While driving,
   * only a target already in front of the plate may contact its advancing face.
   * The whole remaining stroke is reserved so a newly arriving ball stops it.
   */
  step(dt: number, balls: readonly BallSweep[], target?: BallSweep): boolean {
    const actual = this.body.translation();
    // A rejected command must cancel any move already queued for this step.
    this.body.setNextKinematicTranslation(actual);
    // Rapier stores its timestep as float32, so allow its rounding of 1/480.
    if (!Number.isFinite(dt) || dt <= 0 || dt > 1 / 480 + 1e-8)
      throw new RangeError("Invalid timestep");
    if (target && !balls.includes(target))
      throw new RangeError("Target must be included among ball sweeps");
    for (const { from, to, radius } of balls) {
      if (
        ![from.x, from.y, from.z, to.x, to.y, to.z, radius].every(
          Number.isFinite,
        ) ||
        radius <= 0
      )
        throw new RangeError("Invalid ball sweep");
    }
    const destination =
      this.phaseValue === "staging" || this.phaseValue === "retracting"
        ? this.staged
        : this.phaseValue === "driving"
          ? this.driven
          : this.parked;
    if (this.phaseValue === "parked" || this.phaseValue === "staged") {
      this.body.setNextKinematicTranslation(actual);
      return false;
    }
    const dx = destination.x - actual.x,
      dy = destination.y - actual.y,
      dz = destination.z - actual.z,
      distance = Math.hypot(dx, dy, dz);
    if (distance < 1e-5) {
      this.phaseValue =
        this.phaseValue === "staging"
          ? "staged"
          : this.phaseValue === "driving"
            ? "retracting"
            : this.phaseValue === "retracting"
              ? "parking"
              : "parked";
      this.body.setNextKinematicTranslation(actual);
      return false;
    }
    const local = (p: Point) => ({
      x: (p.x - actual.x) * this.forward.x + (p.z - actual.z) * this.forward.z,
      y: p.y - actual.y,
      z: (p.x - actual.x) * this.side.x + (p.z - actual.z) * this.side.z,
    });
    const end = local(destination);
    const speed = this.phaseValue === "driving" ? this.driveSpeed : 0.5;
    const advance = Math.min(speed * dt, distance);
    const blocked = balls.some((ball) => {
      const { from, to } = ball;
      // Include Rapier's speculative contacts and small unpredicted motion.
      const radius = ball.radius + 0.005;
      const a = local(from),
        b = local(to);
      if (
        ball === target &&
        this.phaseValue === "driving" &&
        a.x >= 0.004 &&
        b.x >= 0.004 + advance &&
        b.x >= a.x - 0.0001 &&
        Math.max(Math.abs(a.z), Math.abs(b.z)) <= this.halfWidth &&
        Math.max(Math.abs(a.y), Math.abs(b.y)) <= 0.015
      )
        return false;
      if (
        ball === target &&
        this.phaseValue === "retracting" &&
        a.x >= 0.004 &&
        b.x + advance >= a.x &&
        Math.max(Math.abs(a.z), Math.abs(b.z)) <= this.halfWidth &&
        Math.max(Math.abs(a.y), Math.abs(b.y)) <= 0.015
      )
        return false;
      const half = { x: 0.004, y: 0.015, z: this.halfWidth };
      let low = 0,
        high = 1;
      for (const axis of ["x", "y", "z"] as const) {
        const min = Math.min(0, end[axis]) - half[axis] - radius;
        const max = Math.max(0, end[axis]) + half[axis] + radius;
        const delta = b[axis] - a[axis];
        if (Math.abs(delta) < 1e-12) {
          if (a[axis] < min || a[axis] > max) return false;
        } else {
          const t1 = (min - a[axis]) / delta,
            t2 = (max - a[axis]) / delta;
          low = Math.max(low, Math.min(t1, t2));
          high = Math.min(high, Math.max(t1, t2));
          if (low > high) return false;
        }
      }
      return true;
    });
    const fraction = blocked ? 0 : advance / distance;
    this.body.setNextKinematicTranslation({
      x: actual.x + dx * fraction,
      y: actual.y + dy * fraction,
      z: actual.z + dz * fraction,
    });
    return blocked;
  }
}
