import RAPIER from "@dimforge/rapier3d-compat";
import { replayBody } from "./replay-body";

type Vector = { x: number; y: number; z: number };
type Quaternion = { x: number; y: number; z: number; w: number };

export interface BallSweep {
  readonly from: Vector;
  readonly to: Vector;
  readonly radius: number;
}

/** Component-wise vector subtraction, a - b. */
function subtract(a: Vector, b: Vector): Vector {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

/** Rotate v by q, equivalent to THREE.Vector3#applyQuaternion for unit q. */
function rotate(v: Vector, q: Quaternion): Vector {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + q.y * tz - q.z * ty,
    y: v.y + q.w * ty + q.z * tx - q.x * tz,
    z: v.z + q.w * tz + q.x * ty - q.y * tx,
  };
}

/** Minimum distance from a segment to a box; distance squared is convex. */
function intersectsBox(
  a: Vector,
  b: Vector,
  half: Vector,
  radius: number,
): boolean {
  const distanceSquared = (t: number): number => {
    let result = 0;
    for (const axis of ["x", "y", "z"] as const) {
      const p = a[axis] + (b[axis] - a[axis]) * t;
      const gap = Math.max(0, Math.abs(p) - half[axis]);
      result += gap * gap;
    }
    return result;
  };
  let low = 0,
    high = 1;
  for (let i = 0; i < 48; i++) {
    const left = (2 * low + high) / 3,
      right = (low + 2 * high) / 3;
    if (distanceSquared(left) <= distanceSquared(right)) high = right;
    else low = left;
  }
  return (
    Math.min(
      distanceSquared(0),
      distanceSquared(1),
      distanceSquared((low + high) / 2),
    ) <=
    radius * radius + 1e-12
  );
}

/**
 * A real kinematic stop, translated along its local Y axis. Its advancing
 * face is protected against predicted ball motion, even while already moving.
 * This is a laboratory component; routing still needs its own metering logic.
 */
export class MeterGate {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private readonly origin: Vector;
  private readonly orientation: Quaternion;
  private readonly inverse: Quaternion;
  private readonly half: Vector;
  private fraction = 0;
  private requested = 0;

  constructor(
    world: RAPIER.World,
    closedPosition: Vector,
    rotation: { x: number; y: number; z: number; w: number },
    halfExtents: Vector,
    readonly travel: number,
    readonly duration: number,
  ) {
    if (
      ![
        closedPosition.x,
        closedPosition.y,
        closedPosition.z,
        rotation.x,
        rotation.y,
        rotation.z,
        rotation.w,
        halfExtents.x,
        halfExtents.y,
        halfExtents.z,
        travel,
        duration,
      ].every(Number.isFinite) ||
      Math.min(halfExtents.x, halfExtents.y, halfExtents.z, duration) <= 0 ||
      travel === 0
    )
      throw new RangeError("Invalid metering gate geometry");
    this.origin = {
      x: closedPosition.x,
      y: closedPosition.y,
      z: closedPosition.z,
    };
    const lengthSq =
      rotation.x * rotation.x +
      rotation.y * rotation.y +
      rotation.z * rotation.z +
      rotation.w * rotation.w;
    if (lengthSq < 1e-12) throw new RangeError("Invalid gate rotation");
    const norm = Math.sqrt(lengthSq);
    this.orientation = {
      x: rotation.x / norm,
      y: rotation.y / norm,
      z: rotation.z / norm,
      w: rotation.w / norm,
    };
    this.inverse = {
      x: -this.orientation.x,
      y: -this.orientation.y,
      z: -this.orientation.z,
      w: this.orientation.w,
    };
    this.half = {
      x: halfExtents.x,
      y: halfExtents.y,
      z: halfExtents.z,
    };
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(closedPosition.x, closedPosition.y, closedPosition.z)
        .setRotation(this.orientation),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z),
      this.body,
    );
  }

  replayState() {
    return {
      fraction: this.fraction,
      requested: this.requested,
      body: replayBody(this.body),
    };
  }

  get openness(): number {
    const p = this.body.translation();
    const local = rotate(
      subtract({ x: p.x, y: p.y, z: p.z }, this.origin),
      this.inverse,
    );
    return Math.max(0, Math.min(1, local.y / this.travel));
  }
  requestOpen(open: boolean): void {
    this.requested = open ? 1 : 0;
  }
  hold(): void {
    this.requested = this.openness;
  }

  /** Caller supplies current and predicted ball centers for every ball in the vicinity. */
  step(dt: number, balls: readonly BallSweep[]): boolean {
    // Clear any earlier uncommitted command before validating a replacement.
    this.body.setNextKinematicTranslation(this.body.translation());
    if (!Number.isFinite(dt) || dt <= 0)
      throw new RangeError("Invalid gate timestep");
    this.fraction = this.openness;
    if (Math.abs(this.fraction - this.requested) < 1e-7)
      this.fraction = this.requested;
    const delta = dt / this.duration;
    let next =
      this.requested > this.fraction
        ? Math.min(this.requested, this.fraction + delta)
        : Math.max(this.requested, this.fraction - delta);
    if (Math.abs(next - this.requested) < 1e-12) next = this.requested;
    const movement = (next - this.fraction) * this.travel;
    const leadingFace =
      this.travel * this.fraction + Math.sign(movement) * this.half.y;
    const center: Vector = { x: 0, y: leadingFace + movement / 2, z: 0 };
    for (const { from, to, radius } of balls)
      if (
        ![from.x, from.y, from.z, to.x, to.y, to.z, radius].every(
          Number.isFinite,
        ) ||
        radius <= 0
      )
        throw new RangeError("Invalid ball sweep");
    const blocked = balls.some(({ from, to, radius }) => {
      const local = (v: Vector): Vector =>
        subtract(rotate(subtract(v, this.origin), this.inverse), center);
      const extent: Vector = {
        x: this.half.x,
        y: Math.abs(movement) / 2,
        z: this.half.z,
      };
      const relativeStart = subtract(
        rotate(subtract(from, this.origin), this.inverse),
        { x: 0, y: this.travel * this.fraction, z: 0 },
      );
      const relativeEnd = subtract(
        rotate(subtract(to, this.origin), this.inverse),
        { x: 0, y: this.travel * next, z: 0 },
      );
      // Catch a ball entering through a moving gate's side. An already
      // touching ball may be released by retracting the gate; the leading
      // face test below still prevents motion into that ball.
      const enteringSide =
        !intersectsBox(relativeStart, relativeStart, this.half, radius) &&
        intersectsBox(relativeStart, relativeEnd, this.half, radius);
      return (
        movement !== 0 &&
        (enteringSide || intersectsBox(local(from), local(to), extent, radius))
      );
    });
    if (!blocked) this.fraction = next;
    const position = rotate(
      { x: 0, y: this.travel * this.fraction, z: 0 },
      this.orientation,
    );
    position.x += this.origin.x;
    position.y += this.origin.y;
    position.z += this.origin.z;
    this.body.setNextKinematicTranslation(position);
    return blocked;
  }
}
