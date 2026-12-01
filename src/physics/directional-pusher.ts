import RAPIER from "@dimforge/rapier3d-compat";
import type { BallSweep } from "./meter-gate";
import { PlanarFrame } from "./planar-frame";

type Point = { x: number; y: number; z: number };
type Phase =
  | "parked"
  | "orienting"
  | "staging"
  | "staged"
  | "driving"
  | "retracting"
  | "parking";

/** Laboratory striker that changes direction above the traffic before descending. */
export class DirectionalPusher {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private phaseValue: Phase = "parked";
  private direction = { x: 1, z: 0 };
  private pendingDirection = { x: 1, z: 0 };
  private parked: Point;
  private staged: Point;
  private driven: Point;
  private holding: Point;
  constructor(
    world: RAPIER.World,
    holding: Point,
    private readonly frame = new PlanarFrame(),
    private readonly driveSpeed = 2.8,
  ) {
    if (
      ![holding.x, holding.y, holding.z, driveSpeed].every(Number.isFinite) ||
      driveSpeed <= 0 ||
      driveSpeed > 4
    )
      throw new RangeError("Invalid striker position");
    this.holding = { ...holding };
    this.staged = { x: holding.x - 0.03, y: holding.y, z: holding.z };
    this.parked = { ...this.staged, y: holding.y + 0.1 };
    this.driven = { x: this.staged.x + 0.06, y: holding.y, z: holding.z };
    const start = this.frame.toWorld(this.parked);
    const orientation = this.frame.rotationToWorld({ x: 0, y: 0, z: 0, w: 1 });
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(start.x, start.y, start.z)
        .setRotation(orientation),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.004, 0.015, 0.006)
        .setFriction(0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min),
      this.body,
    );
  }
  get phase(): Phase {
    return this.phaseValue;
  }
  get centered(): boolean {
    return this.phaseValue === "parked" && Math.abs(this.direction.z) < 1e-8;
  }
  center(): void {
    if (this.phaseValue !== "parked") throw new Error("Striker is busy");
    this.pendingDirection = { x: 1, z: 0 };
    this.phaseValue = "orienting";
  }
  select(side: -1 | 1, aim?: { x: number; z: number }): void {
    if (this.phaseValue !== "parked") throw new Error("Striker is busy");
    if (side !== -1 && side !== 1) throw new RangeError("Invalid fork side");
    if (aim && ![aim.x, aim.z].every(Number.isFinite))
      throw new RangeError("Invalid striker aim");
    if (aim) this.holding = { x: aim.x, y: this.holding.y, z: aim.z };
    const length = Math.hypot(1, 0.4);
    this.pendingDirection = { x: 1 / length, z: (side * 0.4) / length };
    this.phaseValue = "orienting";
  }
  stage(): void {
    if (this.phaseValue !== "parked") throw new Error("Striker is busy");
    this.phaseValue = "staging";
  }
  drive(): void {
    if (this.phaseValue !== "staged") throw new Error("Striker is not staged");
    this.phaseValue = "driving";
  }
  step(dt: number, balls: readonly BallSweep[], target?: BallSweep): boolean {
    const worldPosition = this.body.translation(),
      worldRotation = this.body.rotation();
    const actual = this.frame.toLocal(worldPosition),
      rotation = this.frame.rotationToLocal(worldRotation);
    this.body.setNextKinematicTranslation(worldPosition);
    this.body.setNextKinematicRotation(worldRotation);
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 480 + 1e-8 ||
      (target && !balls.includes(target))
    )
      throw new RangeError("Invalid striker step");
    for (const { from, to, radius } of balls)
      if (
        ![from.x, from.y, from.z, to.x, to.y, to.z, radius].every(
          Number.isFinite,
        ) ||
        radius <= 0
      )
        throw new RangeError("Invalid ball sweep");
    const localBalls = balls.map((ball) => ({
      from: this.frame.toLocal(ball.from),
      to: this.frame.toLocal(ball.to),
      radius: ball.radius,
    }));
    const localTarget = target ? localBalls[balls.indexOf(target)] : undefined;
    if (this.phaseValue === "parked" || this.phaseValue === "staged")
      return false;
    if (this.phaseValue === "orienting") {
      const goal = {
        x: this.holding.x - this.pendingDirection.x * 0.03,
        y: this.holding.y + 0.1,
        z: this.holding.z - this.pendingDirection.z * 0.03,
      };
      const occupied = localBalls.some(({ from, to, radius }) => {
        const clearance = radius + 0.005;
        const overlap = (a: number, b: number, lo: number, hi: number) =>
          Math.max(a, b) >= lo - clearance && Math.min(a, b) <= hi + clearance;
        return (
          overlap(from.x, to.x, this.holding.x - 0.06, this.holding.x + 0.01) &&
          overlap(from.y, to.y, goal.y - 0.015, goal.y + 0.015) &&
          overlap(from.z, to.z, this.holding.z - 0.06, this.holding.z + 0.06)
        );
      });
      if (occupied) return true;
      const yaw = Math.atan2(
        2 * (rotation.w * rotation.y + rotation.x * rotation.z),
        1 - 2 * (rotation.y * rotation.y + rotation.z * rotation.z),
      );
      const goalYaw = -Math.atan2(
        this.pendingDirection.z,
        this.pendingDirection.x,
      );
      let delta = goalYaw - yaw;
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      const dx = goal.x - actual.x,
        dy = goal.y - actual.y,
        dz = goal.z - actual.z,
        distance = Math.hypot(dx, dy, dz);
      if (distance < 1e-5 && Math.abs(delta) < 1e-5) {
        this.direction = this.pendingDirection;
        this.staged = {
          x: this.holding.x - this.direction.x * 0.03,
          y: this.holding.y,
          z: this.holding.z - this.direction.z * 0.03,
        };
        this.parked = goal;
        this.driven = {
          x: this.staged.x + this.direction.x * 0.06,
          y: this.staged.y,
          z: this.staged.z + this.direction.z * 0.06,
        };
        this.phaseValue = "parked";
        return false;
      }
      const fraction = distance ? Math.min(1, (0.5 * dt) / distance) : 0;
      const nextYaw =
        yaw + Math.sign(delta) * Math.min(Math.abs(delta), 4 * dt);
      this.body.setNextKinematicTranslation(
        this.frame.toWorld({
          x: actual.x + dx * fraction,
          y: actual.y + dy * fraction,
          z: actual.z + dz * fraction,
        }),
      );
      this.body.setNextKinematicRotation(
        this.frame.rotationToWorld({
          x: 0,
          y: Math.sin(nextYaw / 2),
          z: 0,
          w: Math.cos(nextYaw / 2),
        }),
      );
      return false;
    }
    const destination =
      this.phaseValue === "staging" || this.phaseValue === "retracting"
        ? this.staged
        : this.phaseValue === "driving"
          ? this.driven
          : this.parked;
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
      return false;
    }
    const f = this.direction,
      side = { x: -f.z, z: f.x };
    const local = (p: Point) => ({
      x: (p.x - actual.x) * f.x + (p.z - actual.z) * f.z,
      y: p.y - actual.y,
      z: (p.x - actual.x) * side.x + (p.z - actual.z) * side.z,
    });
    const end = local(destination),
      speed = this.phaseValue === "driving" ? this.driveSpeed : 0.5,
      advance = Math.min(speed * dt, distance);
    const blocked = localBalls.some((ball) => {
      const a = local(ball.from),
        b = local(ball.to),
        radius = ball.radius + 0.005;
      if (
        ball === localTarget &&
        this.phaseValue === "driving" &&
        a.x >= 0.004 &&
        b.x >= 0.004 + advance &&
        b.x >= a.x - 0.0001 &&
        Math.max(Math.abs(a.z), Math.abs(b.z)) <= 0.006 &&
        Math.max(Math.abs(a.y), Math.abs(b.y)) <= 0.015
      )
        return false;
      if (
        ball === localTarget &&
        this.phaseValue === "retracting" &&
        a.x >= 0.004 &&
        b.x + advance >= a.x &&
        Math.max(Math.abs(a.z), Math.abs(b.z)) <= 0.006 &&
        Math.max(Math.abs(a.y), Math.abs(b.y)) <= 0.015
      )
        return false;
      let low = 0,
        high = 1;
      const half = { x: 0.004, y: 0.015, z: 0.006 };
      for (const axis of ["x", "y", "z"] as const) {
        const min = Math.min(0, end[axis]) - half[axis] - radius,
          max = Math.max(0, end[axis]) + half[axis] + radius,
          delta = b[axis] - a[axis];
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
    this.body.setNextKinematicTranslation(
      this.frame.toWorld({
        x: actual.x + dx * fraction,
        y: actual.y + dy * fraction,
        z: actual.z + dz * fraction,
      }),
    );
    return blocked;
  }
}
