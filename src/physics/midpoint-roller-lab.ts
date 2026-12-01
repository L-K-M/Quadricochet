import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { SideKicker } from "./side-kicker";
import { hasFiniteBallMotion, isCenteredBall } from "./ball-identity";
import { MeterGate } from "./meter-gate";
import { sweptBox } from "./swept-box";
import { crownHeight } from "../table/crown";

type Ball = { id: string; body: RAPIER.RigidBody; collider: RAPIER.Collider };
const compatible = (a: number, b: number) =>
  ((a >>> 16) & b & 0xffff) !== 0 && ((b >>> 16) & a & 0xffff) !== 0;

/**
 * Disposable physical rail experiment. The rotating cylinders provide only
 * contact friction; the narrow center pad is a separately sensed coil. This
 * is not installed in the playable table or certified for traffic.
 */
export class MidpointRollerLab {
  readonly center: SideKicker;
  readonly rails: RAPIER.Collider[] = [];
  readonly rollers: RAPIER.Collider[] = [];
  readonly bodies: RAPIER.RigidBody[] = [];
  readonly stops: readonly [MeterGate, MeterGate];
  private readonly ends: (-1 | 1)[] = [];
  private readonly centers: number[] = [];
  private owner: string | null = null;
  private ownerBody: RAPIER.RigidBody | null = null;
  private ownerCollider: RAPIER.Collider | null = null;
  private ownerPulsed = false;
  private ownerEntered = false;
  private ownerClearSteps = 0;
  private ownerSawSupport = false;
  private ownerSupportAge = 0;
  private ownerEnd: -1 | 1 | null = null;
  private ownerInside = false;
  private withdrawingGrant = false;
  private lastOwner: string | null = null;
  private activeEnd: -1 | 1 | null = null;
  private activeInside = false;
  private readonly rollerSpeed: number;
  private readonly support: RAPIER.Collider | null;
  private readonly supportPosition: { x: number; y: number; z: number } | null;
  private readonly supportRotation: {
    x: number;
    y: number;
    z: number;
    w: number;
  } | null;
  private lastTick = -1;
  private stepsThisTick = 0;

  constructor(
    readonly world: RAPIER.World,
    readonly side: -1 | 1,
    original: SideKicker,
    options: {
      centerImpulse?: number;
      rollerSpeed?: number;
      support?: RAPIER.Collider;
    } = {},
  ) {
    const centerImpulse = options.centerImpulse ?? 0.3;
    this.rollerSpeed = options.rollerSpeed ?? 200;
    this.support = options.support ?? null;
    this.supportPosition = this.support
      ? { ...this.support.translation() }
      : null;
    this.supportRotation = this.support ? { ...this.support.rotation() } : null;
    const originalCollider = original.collider;
    if (
      original.side !== side ||
      !originalCollider ||
      !originalCollider.isValid() ||
      world.getCollider(originalCollider.handle) !== originalCollider ||
      !Number.isFinite(centerImpulse) ||
      centerImpulse < 0.05 ||
      centerImpulse > 0.5 ||
      !Number.isFinite(this.rollerSpeed) ||
      this.rollerSpeed <= 0 ||
      this.rollerSpeed > 300 ||
      (this.support !== null &&
        (!this.support.isValid() ||
          world.getCollider(this.support.handle) !== this.support ||
          !this.support.isEnabled() ||
          this.support.isSensor() ||
          (this.support.parent() !== null &&
            !this.support.parent()!.isFixed())))
    )
      throw new Error("Invalid midpoint rail replacement");
    world.removeCollider(originalCollider, true);
    const rail = (lo: number, hi: number, y: number, halfY: number) => {
      if (hi <= lo) return;
      this.rails.push(
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.005, halfY, (hi - lo) / 2)
            .setTranslation(side * 1.193, y, (lo + hi) / 2)
            .setFriction(0),
        ),
      );
    };
    // Continuous backing above and below the roller slots. The center pad
    // fills the gap between the two mirrored halves.
    for (const [lo, hi] of [
      [-0.3, -0.006],
      [0.006, 0.3],
    ] as const) {
      rail(lo, hi, 0.027, 0.027);
      rail(lo, hi, 0.093, 0.027);
    }
    const centers = ([-1, 1] as const)
      .flatMap((end) =>
        Array.from({ length: 21 }, (_, i) => end * (0.0091 + i * 0.0062)),
      )
      .sort((a, b) => a - b);
    const occupied = [
      ...centers.map((z) => ({ lo: z - 0.00305, hi: z + 0.00305 })),
      { lo: -0.006, hi: 0.006 },
    ].sort((a, b) => a.lo - b.lo);
    let at = -0.3;
    for (const span of occupied) {
      rail(at, span.lo, 0.06, 0.006);
      at = span.hi;
    }
    rail(at, 0.3, 0.06, 0.006);
    this.center = new SideKicker(world, side, {
      halfLength: 0.006,
      impulse: centerImpulse,
    });
    this.stops = ([-1, 1] as const).map(
      (end) =>
        new MeterGate(
          world,
          { x: side * 1.1784, y: 0.06, z: end * 0.037 },
          { x: 0, y: 0, z: 0, w: 1 },
          { x: 0.0094, y: 0.01, z: 0.00075 },
          0.08,
          0.2,
        ),
    ) as [MeterGate, MeterGate];
    for (const z of centers) {
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicVelocityBased()
          .setTranslation(side * 1.1907, 0.06, z)
          .setAngvel({ x: 0, y: 0, z: 0 }),
      );
      this.bodies.push(body);
      this.ends.push(z < 0 ? -1 : 1);
      this.centers.push(z);
      this.rollers.push(
        world.createCollider(
          RAPIER.ColliderDesc.cylinder(0.006, 0.003)
            .setFriction(2)
            .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max),
          body,
        ),
      );
    }
  }

  private validateHardware(): void {
    const center = this.center.requireCollider();
    if (
      !center.isValid() ||
      !center.isEnabled() ||
      this.world.getCollider(center.handle) !== center ||
      center.parent() !== null ||
      center.isSensor() ||
      center.shape.type !== RAPIER.ShapeType.Cuboid
    )
      throw new Error("Invalid midpoint center pad");
    const centerP = center.translation(),
      centerHalf = center.halfExtents()!,
      centerQ = center.rotation();
    if (
      ![
        centerP.x,
        centerP.y,
        centerP.z,
        centerHalf.x,
        centerHalf.y,
        centerHalf.z,
        centerQ.x,
        centerQ.y,
        centerQ.z,
        centerQ.w,
      ].every(Number.isFinite) ||
      Math.hypot(centerP.x - this.side * 1.193, centerP.y - 0.06, centerP.z) >
        0.00001 ||
      Math.abs(centerHalf.x - 0.005) > 0.00001 ||
      Math.abs(centerHalf.y - 0.06) > 0.00001 ||
      Math.abs(centerHalf.z - 0.006) > 0.00001 ||
      Math.hypot(centerQ.x, centerQ.y, centerQ.z) > 0.00001 ||
      Math.abs(Math.abs(centerQ.w) - 1) > 0.00001
    )
      throw new Error("Invalid midpoint center pad geometry");
    for (const [index, stop] of this.stops.entries()) {
      const body = stop.body,
        collider = stop.collider;
      if (
        !body.isValid() ||
        !body.isEnabled() ||
        !body.isKinematic() ||
        this.world.getRigidBody(body.handle) !== body ||
        !collider.isValid() ||
        !collider.isEnabled() ||
        collider.isSensor() ||
        this.world.getCollider(collider.handle) !== collider ||
        collider.parent() !== body ||
        collider.shape.type !== RAPIER.ShapeType.Cuboid
      )
        throw new Error("Invalid midpoint stop");
      const p = body.translation(),
        c = collider.translation(),
        half = collider.halfExtents()!,
        q = collider.rotation();
      if (
        ![
          p.x,
          p.y,
          p.z,
          c.x,
          c.y,
          c.z,
          half.x,
          half.y,
          half.z,
          q.x,
          q.y,
          q.z,
          q.w,
        ].every(Number.isFinite) ||
        Math.hypot(
          p.x - this.side * 1.1784,
          p.z - (index === 0 ? -0.037 : 0.037),
        ) > 0.00001 ||
        p.y < 0.05999 ||
        p.y > 0.14001 ||
        Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) > 0.000001 ||
        Math.abs(half.x - 0.0094) > 0.00001 ||
        Math.abs(half.y - 0.01) > 0.00001 ||
        Math.abs(half.z - 0.00075) > 0.00001 ||
        Math.hypot(q.x, q.y, q.z) > 0.00001 ||
        Math.abs(Math.abs(q.w) - 1) > 0.00001
      )
        throw new Error("Invalid midpoint stop geometry");
    }
    for (const [index, roller] of this.rollers.entries()) {
      const body = this.bodies[index];
      if (
        !body.isValid() ||
        !body.isEnabled() ||
        !body.isKinematic() ||
        this.world.getRigidBody(body.handle) !== body ||
        !roller.isValid() ||
        !roller.isEnabled() ||
        roller.isSensor() ||
        this.world.getCollider(roller.handle) !== roller ||
        roller.parent() !== body ||
        roller.shape.type !== RAPIER.ShapeType.Cylinder ||
        Math.abs(roller.radius() - 0.003) > 0.00001 ||
        Math.abs(roller.halfHeight() - 0.006) > 0.00001
      )
        throw new Error("Invalid midpoint roller");
      const p = body.translation(),
        c = roller.translation(),
        q = roller.rotation(),
        v = body.linvel(),
        spin = body.angvel(),
        expectedSpin =
          this.ends[index] === this.activeEnd &&
          (!this.activeInside || Math.abs(p.z) < 0.034)
            ? -this.side * this.ends[index] * this.rollerSpeed
            : 0;
      if (
        ![
          p.x,
          p.y,
          p.z,
          c.x,
          c.y,
          c.z,
          q.x,
          q.y,
          q.z,
          q.w,
          v.x,
          v.y,
          v.z,
          spin.x,
          spin.y,
          spin.z,
        ].every(Number.isFinite) ||
        Math.hypot(v.x, v.y, v.z) > 0.000001 ||
        Math.hypot(spin.x, spin.z) > 0.000001 ||
        Math.abs(spin.y - expectedSpin) > 0.0001 ||
        Math.hypot(
          p.x - this.side * 1.1907,
          p.y - 0.06,
          p.z - this.centers[index],
        ) > 0.00001 ||
        Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) > 0.000001 ||
        Math.hypot(q.x, q.z) > 0.00001
      )
        throw new Error("Invalid midpoint roller geometry");
    }
  }

  private holdHardware(): void {
    for (const stop of this.stops)
      if (stop.body.isValid())
        stop.body.setNextKinematicTranslation(stop.body.translation());
    for (const body of this.bodies)
      if (body.isValid()) {
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
    this.activeEnd = null;
    this.activeInside = false;
  }

  replayState() {
    return {
      side: this.side,
      owner: this.owner,
      ownerEnd: this.ownerEnd,
      ownerInside: this.ownerInside,
      withdrawingGrant: this.withdrawingGrant,
      ownerPulsed: this.ownerPulsed,
      ownerEntered: this.ownerEntered,
      ownerClearSteps: this.ownerClearSteps,
      ownerSawSupport: this.ownerSawSupport,
      ownerSupportAge: this.ownerSupportAge,
      lastOwner: this.lastOwner,
      activeEnd: this.activeEnd,
      activeInside: this.activeInside,
      lastTick: this.lastTick,
      stepsThisTick: this.stepsThisTick,
      stops: this.stops.map((stop) => stop.replayState()),
      center: this.center.replayState(),
    };
  }

  private touches(ball: Ball, collider: RAPIER.Collider): boolean {
    if (!collider.isValid() || !collider.isEnabled() || collider.isSensor())
      return false;
    const parent = collider.parent();
    const collisionType = parent
      ? RAPIER.ActiveCollisionTypes.DYNAMIC_KINEMATIC
      : RAPIER.ActiveCollisionTypes.DYNAMIC_FIXED;
    if (
      (parent &&
        (!parent.isValid() || !parent.isEnabled() || !parent.isKinematic())) ||
      ((collider.activeCollisionTypes() |
        ball.collider.activeCollisionTypes()) &
        collisionType) ===
        0 ||
      !compatible(
        collider.collisionGroups(),
        ball.collider.collisionGroups(),
      ) ||
      !compatible(collider.solverGroups(), ball.collider.solverGroups())
    )
      return false;
    if (parent) {
      const a = parent.translation(),
        b = collider.translation();
      if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 0.000001) return false;
    }
    const a = collider.contactCollider(ball.collider, 0),
      b = ball.collider.contactCollider(collider, 0);
    return (
      !!a &&
      !!b &&
      a.distance <= 0 &&
      b.distance <= 0 &&
      a.distance >= -0.001 &&
      b.distance >= -0.001 &&
      a.normal1.x * -this.side > 0.5 &&
      a.normal1.x * b.normal1.x +
        a.normal1.y * b.normal1.y +
        a.normal1.z * b.normal1.z <
        -0.99
    );
  }

  private supportUsable(ball: Ball): boolean {
    const support = this.support;
    if (
      !support ||
      !support.isValid() ||
      !support.isEnabled() ||
      support.isSensor() ||
      this.world.getCollider(support.handle) !== support ||
      (support.parent() !== null &&
        (!support.parent()!.isValid() ||
          !support.parent()!.isEnabled() ||
          !support.parent()!.isFixed() ||
          this.world.getRigidBody(support.parent()!.handle) !==
            support.parent())) ||
      ((support.activeCollisionTypes() | ball.collider.activeCollisionTypes()) &
        RAPIER.ActiveCollisionTypes.DYNAMIC_FIXED) ===
        0 ||
      !compatible(support.collisionGroups(), ball.collider.collisionGroups()) ||
      !compatible(support.solverGroups(), ball.collider.solverGroups())
    )
      return false;
    const original = this.supportPosition!,
      originalQ = this.supportRotation!,
      current = support.translation(),
      currentQ = support.rotation();
    if (
      ![
        original.x,
        original.y,
        original.z,
        originalQ.x,
        originalQ.y,
        originalQ.z,
        originalQ.w,
        current.x,
        current.y,
        current.z,
        currentQ.x,
        currentQ.y,
        currentQ.z,
        currentQ.w,
      ].every(Number.isFinite) ||
      Math.hypot(
        original.x - current.x,
        original.y - current.y,
        original.z - current.z,
      ) > 0.000001 ||
      Math.abs(
        originalQ.x * currentQ.x +
          originalQ.y * currentQ.y +
          originalQ.z * currentQ.z +
          originalQ.w * currentQ.w,
      ) < 0.999999
    )
      return false;
    const parent = support.parent();
    if (parent) {
      const local = support.translationWrtParent(),
        localQ = support.rotationWrtParent();
      if (!local || !localQ) return false;
      const parentQ = new THREE.Quaternion().copy(parent.rotation()),
        expected = new THREE.Vector3()
          .copy(local)
          .applyQuaternion(parentQ)
          .add(new THREE.Vector3().copy(parent.translation())),
        actual = support.translation(),
        expectedQ = parentQ.multiply(new THREE.Quaternion().copy(localQ)),
        actualQ = new THREE.Quaternion().copy(support.rotation());
      if (
        ![
          expected.x,
          expected.y,
          expected.z,
          actual.x,
          actual.y,
          actual.z,
          expectedQ.x,
          expectedQ.y,
          expectedQ.z,
          expectedQ.w,
          actualQ.x,
          actualQ.y,
          actualQ.z,
          actualQ.w,
        ].every(Number.isFinite) ||
        Math.hypot(
          expected.x - actual.x,
          expected.y - actual.y,
          expected.z - actual.z,
        ) > 0.000001 ||
        Math.abs(expectedQ.dot(actualQ)) < 0.999999
      )
        return false;
    }
    return true;
  }

  private supported(ball: Ball): boolean {
    if (!this.supportUsable(ball)) return false;
    const support = this.support!;
    const a = support.contactCollider(ball.collider, 0),
      b = ball.collider.contactCollider(support, 0);
    return (
      !!a &&
      !!b &&
      [
        a.distance,
        b.distance,
        a.normal1.x,
        a.normal1.y,
        a.normal1.z,
        b.normal1.x,
        b.normal1.y,
        b.normal1.z,
      ].every(Number.isFinite) &&
      a.distance <= 0 &&
      b.distance <= 0 &&
      a.distance >= -0.001 &&
      b.distance >= -0.001 &&
      a.normal1.y > 0.5 &&
      a.normal1.x * b.normal1.x +
        a.normal1.y * b.normal1.y +
        a.normal1.z * b.normal1.z <
        -0.99
    );
  }

  /**
   * Call once after each actual world step. Rapier exposes no world-step
   * counter, so the clearance timer trusts this caller-supplied cadence.
   * Stopping rollers is not a physical ball stop.
   */
  step(tick: number, balls: readonly Ball[]): void {
    try {
      this.advance(tick, balls);
    } catch (error) {
      this.holdHardware();
      throw error;
    }
  }

  private advance(tick: number, balls: readonly Ball[]): void {
    if (!Number.isSafeInteger(tick) || tick < 0) {
      this.holdHardware();
      throw new RangeError("Invalid midpoint roller tick");
    }
    if (
      !Array.isArray(balls) ||
      balls.some(
        (ball) =>
          !ball || typeof ball !== "object" || !ball.body || !ball.collider,
      ) ||
      new Set(balls.map((ball) => ball.id)).size !== balls.length ||
      new Set(balls.map((ball) => ball.body)).size !== balls.length ||
      new Set(balls.map((ball) => ball.collider)).size !== balls.length ||
      balls.some(
        (ball) =>
          typeof ball.id !== "string" ||
          ball.id.length === 0 ||
          !isCenteredBall(this.world, ball, true) ||
          !hasFiniteBallMotion(ball.body) ||
          !ball.body.isEnabled() ||
          !ball.collider.isEnabled() ||
          (() => {
            const a = ball.body.translation(),
              b = ball.collider.translation();
            return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 0.000001;
          })(),
      )
    ) {
      this.holdHardware();
      throw new Error("Invalid midpoint roller ball set");
    }
    const dt = this.world.timestep;
    if (
      !Number.isFinite(dt) ||
      ![2, 4].some((rate) => Math.abs(dt - 1 / (240 * rate)) < 1e-8)
    )
      throw new RangeError("Unsupported midpoint roller timestep");
    this.validateHardware();
    for (const ball of balls)
      for (const collider of [
        this.center.requireCollider(),
        ...this.stops.map((stop) => stop.collider),
        ...this.rollers,
      ]) {
        const kind = collider.parent()
          ? RAPIER.ActiveCollisionTypes.DYNAMIC_KINEMATIC
          : RAPIER.ActiveCollisionTypes.DYNAMIC_FIXED;
        if (
          ((collider.activeCollisionTypes() |
            ball.collider.activeCollisionTypes()) &
            kind) ===
            0 ||
          !compatible(
            collider.collisionGroups(),
            ball.collider.collisionGroups(),
          ) ||
          !compatible(collider.solverGroups(), ball.collider.solverGroups())
        )
          throw new Error("Midpoint hardware cannot collide with traffic");
      }
    const microsteps = Math.round(1 / (240 * dt));
    if (
      this.lastTick >= 0 &&
      (tick < this.lastTick ||
        tick > this.lastTick + 1 ||
        (tick === this.lastTick && this.stepsThisTick >= microsteps))
    )
      throw new RangeError("Invalid midpoint roller step order");
    const sweeps = balls.map((ball) => {
      const from = ball.body.translation(),
        v = ball.body.linvel();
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
    let target = balls.find((ball) => ball.id === this.owner);
    if (!target && this.owner && this.ownerBody?.isValid()) {
      this.holdHardware();
      throw new Error("Midpoint roller owner is missing from traffic");
    }
    if (
      target &&
      (target.body !== this.ownerBody || target.collider !== this.ownerCollider)
    ) {
      this.holdHardware();
      throw new Error("Midpoint roller owner identity changed");
    }
    this.stepsThisTick = tick === this.lastTick ? this.stepsThisTick + 1 : 1;
    this.lastTick = tick;
    if (target && this.withdrawingGrant) {
      this.holdHardware();
      for (const stop of this.stops) {
        stop.requestOpen(false);
        stop.step(dt, sweeps);
      }
      const p = target.body.translation();
      if (
        this.stops.every((stop) => stop.openness < 0.001) &&
        this.ownerEnd !== null &&
        p.z * this.ownerEnd > 0.05125
      ) {
        this.lastOwner = this.owner;
        this.owner = null;
        this.ownerBody = null;
        this.ownerCollider = null;
        this.ownerEnd = null;
        this.withdrawingGrant = false;
      }
      return;
    }
    if (target) {
      const p = target.body.translation();
      if (this.ownerInside && Math.abs(p.z) > 0.006)
        this.ownerEnd = p.z < 0 ? -1 : 1;
      if (this.ownerPulsed) {
        const height = p.y - crownHeight(p.x, p.z);
        this.ownerEntered ||= Math.abs(p.x) < 0.8865 && Math.abs(p.z) < 0.1865;
        if (
          this.ownerEntered &&
          Math.abs(p.x) < 0.9865 &&
          Math.abs(p.z) < 0.2065 &&
          height >= 0.005 &&
          height <= 0.085 &&
          this.supportUsable(target)
        ) {
          this.ownerClearSteps++;
          if (this.supported(target)) {
            this.ownerSawSupport = true;
            this.ownerSupportAge = 0;
          } else if (this.ownerSawSupport) this.ownerSupportAge++;
        } else {
          this.ownerEntered = false;
          this.ownerClearSteps = 0;
          this.ownerSawSupport = false;
          this.ownerSupportAge = 0;
        }
        if (
          this.ownerSawSupport &&
          this.ownerSupportAge <= Math.round(0.05 / dt) &&
          this.ownerClearSteps >= Math.round(1 / dt)
        )
          target = undefined;
      } else if (p.x * this.side < 1.14 || Math.abs(p.z) > 0.16) {
        this.holdHardware();
        return;
      }
    }
    if (!target) {
      if (this.owner) this.lastOwner = this.owner;
      this.owner = null;
      this.ownerBody = null;
      this.ownerCollider = null;
      this.ownerPulsed = false;
      this.ownerEntered = false;
      this.ownerClearSteps = 0;
      this.ownerSawSupport = false;
      this.ownerSupportAge = 0;
      this.ownerEnd = null;
      this.ownerInside = false;
      this.withdrawingGrant = false;
      const nearby = balls.filter((ball) => {
        const p = ball.body.translation();
        return p.x * this.side > 1.14 && Math.abs(p.z) < 0.051;
      });
      const candidates = balls
        .filter((ball) => {
          const p = ball.body.translation();
          return (
            p.x * this.side > 1.14 &&
            Math.abs(p.z) < 0.14 &&
            Math.abs(p.z) > 0.006 &&
            p.y > 0.02 &&
            p.y < 0.12
          );
        })
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      if (this.stops.every((stop) => stop.openness < 0.001)) {
        if (
          nearby.length === 1 &&
          Math.abs(nearby[0].body.translation().z) < 0.023 &&
          (this.touches(nearby[0], this.center.requireCollider()) ||
            this.rollers.some((roller) => this.touches(nearby[0], roller)))
        ) {
          target = nearby[0];
          this.ownerInside = true;
        } else if (nearby.length === 0) {
          const contacting = candidates.filter((ball) =>
            this.rollers.some((roller) => this.touches(ball, roller)),
          );
          target =
            contacting.find(
              (ball) => this.lastOwner !== null && ball.id > this.lastOwner,
            ) ?? contacting[0];
        }
      }
      if (target) {
        this.owner = target.id;
        this.ownerBody = target.body;
        this.ownerCollider = target.collider;
        this.ownerEnd = target.body.translation().z < 0 ? -1 : 1;
      }
    }
    const blocked =
      !!target &&
      balls.some((ball) => {
        if (ball === target) return false;
        const from = ball.body.translation(),
          v = ball.body.linvel();
        const sweep = {
          from,
          to: {
            x: from.x + v.x * 0.25,
            y: from.y + v.y * 0.25,
            z: from.z + v.z * 0.25,
          },
          radius: 0.0135,
        };
        const minX = this.side === 1 ? 1.14 : -1.21,
          maxX = this.side === 1 ? 1.21 : -1.14;
        if (
          sweptBox(
            sweep,
            { x: minX, y: 0.02, z: -0.034 },
            { x: maxX, y: 0.12, z: 0.034 },
          )
        )
          return true;
        return this.rollers.some((roller, index) => {
          if (this.ends[index] !== this.ownerEnd) return false;
          const p = roller.translation();
          if (this.ownerInside && Math.abs(p.z) >= 0.034) return false;
          return sweptBox(
            sweep,
            { x: p.x - 0.003, y: p.y - 0.006, z: p.z - 0.003 },
            { x: p.x + 0.003, y: p.y + 0.006, z: p.z + 0.003 },
          );
        });
      });
    if (
      blocked &&
      target &&
      !this.ownerPulsed &&
      !this.ownerInside &&
      this.ownerEnd !== null &&
      target.body.translation().z * this.ownerEnd > 0.052 &&
      target.body.translation().x * this.side > 1.155 &&
      balls.some((ball) => {
        if (ball === target) return false;
        const p = ball.body.translation();
        return (
          p.x * this.side > 1.14 &&
          Math.abs(p.z) < 0.023 &&
          p.y > 0.02 &&
          p.y < 0.12
        );
      })
    ) {
      // A ball returned inside while the reserved ball is still fully outside
      // its stop. Withdraw the uncommitted grant; each blade still uses its
      // own swept-ball guard while closing.
      this.holdHardware();
      this.withdrawingGrant = true;
      for (const stop of this.stops) {
        stop.requestOpen(false);
        stop.step(dt, sweeps);
      }
      return;
    }
    if (blocked) this.holdHardware();
    else
      for (const [index, stop] of this.stops.entries()) {
        const end = index === 0 ? -1 : 1;
        stop.requestOpen(
          Boolean(target && !this.ownerInside && this.ownerEnd === end),
        );
        stop.step(dt, sweeps);
      }
    const selectedStop = this.ownerEnd === -1 ? this.stops[0] : this.stops[1],
      otherStop = this.ownerEnd === -1 ? this.stops[1] : this.stops[0];
    const ready =
      !!target &&
      (this.ownerInside
        ? selectedStop.openness < 0.001
        : selectedStop.openness > 0.999) &&
      otherStop.openness < 0.001;
    const end =
      target &&
      !blocked &&
      ready &&
      target.body.translation().x * this.side > 1.155
        ? this.ownerEnd
        : null;
    if (end !== this.activeEnd || this.ownerInside !== this.activeInside) {
      for (const [index, body] of this.bodies.entries())
        body.setAngvel(
          {
            x: 0,
            y:
              this.ends[index] === end &&
              (!this.ownerInside || Math.abs(body.translation().z) < 0.034)
                ? -this.side * this.ends[index] * this.rollerSpeed
                : 0,
            z: 0,
          },
          true,
        );
      this.activeEnd = end;
      this.activeInside = this.ownerInside;
    }
    if (target && !blocked && ready) {
      const before = this.center.replayState().coil.nextTick;
      this.center.step(this.world, tick, [target]);
      if (this.center.replayState().coil.nextTick !== before) {
        this.ownerPulsed = true;
        this.ownerEntered = false;
        this.ownerClearSteps = 0;
        this.ownerSawSupport = false;
        this.ownerSupportAge = 0;
      }
    }
  }
}
