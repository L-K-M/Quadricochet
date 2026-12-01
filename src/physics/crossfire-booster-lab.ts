import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { MeterGate, type BallSweep } from "./meter-gate";
import { PocketPusher } from "./pocket-pusher";
import { MechanismWatchdog } from "../core/mechanism-watchdog";
import { hasFiniteBallMotion, isCenteredBall } from "./ball-identity";
import { CENTERED_OUTLET, centeredOutletZ } from "./crossfire-centered-layout";
import { CrossfireMouthWitness } from "./crossfire-mouth";

type Ball = { id: string; body: RAPIER.RigidBody; collider: RAPIER.Collider };
// The four mirrored outlet geometries do not all deliver the same crossing
// speed from one striker setting. These calibrated defaults keep the sampled
// laboratory shots in the 1.7-2.5 m/s acceptance band.
const RECEIVER_DRIVE_SPEED: Record<PlayerId, number> = Object.freeze({
  1: 2.2,
  2: 2.4,
  3: 2.4,
  4: 2.05,
});
const compatibleGroups = (a: number, b: number) =>
  ((a >>> 16) & b & 0xffff) !== 0 && ((b >>> 16) & a & 0xffff) !== 0;
/** Compute the collider pose from its current parent, even before propagation. */
function currentColliderPose(collider: RAPIER.Collider) {
  const parent = collider.parent();
  if (!parent)
    return { position: collider.translation(), rotation: collider.rotation() };
  const position = collider.translationWrtParent();
  const rotation = collider.rotationWrtParent();
  if (!position || !rotation) return null;
  const parentRotation = new THREE.Quaternion().copy(parent.rotation());
  return {
    position: new THREE.Vector3()
      .copy(position)
      .applyQuaternion(parentRotation)
      .add(new THREE.Vector3().copy(parent.translation())),
    rotation: parentRotation.multiply(new THREE.Quaternion().copy(rotation)),
  };
}
/** Experimental physical outlet stop and striker. Not installed in gameplay. */
export class CrossfireBoosterLab {
  readonly gate: MeterGate;
  readonly pusher: PocketPusher;
  readonly support: RAPIER.Collider;
  readonly supports: readonly RAPIER.Collider[];
  readonly holding: { x: number; y: number; z: number };
  phase:
    | "waiting"
    | "staging"
    | "opening"
    | "driving"
    | "closing"
    | "done"
    | "fault" = "waiting";
  private stableSteps = 0;
  private previous: { x: number; y: number; z: number } | null = null;
  private contacted = false;
  private strokeBefore = false;
  private pusherBefore = 0;
  private crossed = false;
  fault: string | null = null;
  private readonly mouth: CrossfireMouthWitness | null;
  private readonly sx: -1 | 1;
  private readonly sz: -1 | 1;
  private target: Ball | null = null;
  private awaitingPhysics = false;
  private readonly watch = new MechanismWatchdog();
  private watching = false;
  private lastTick = -1;
  private progressSinceWatch = false;
  private progressReference: { x: number; y: number; z: number } | null = null;
  private hardwareReference: {
    gate: number;
    pusher: { x: number; y: number; z: number };
  } | null = null;
  searchRequested = false;
  constructor(
    private readonly world: RAPIER.World,
    receiver: PlayerId,
    driveSpeed?: number,
    options: { centering?: boolean } = {},
  ) {
    const speed = driveSpeed ?? RECEIVER_DRIVE_SPEED[receiver];
    const sx = receiver === 1 || receiver === 4 ? -1 : 1;
    const sz = receiver <= 2 ? -1 : 1;
    this.sx = sx;
    this.sz = sz;
    this.mouth = options.centering
      ? new CrossfireMouthWitness(sx, sz, true)
      : null;
    const run = options.centering ? 0.054 : 0.094;
    const rise = options.centering ? run * CENTERED_OUTLET.slope : 0.068;
    const length = Math.hypot(run, rise);
    const forward = { x: (sx * run) / length, z: (sz * rise) / length };
    const gate = {
      x: sx * CENTERED_OUTLET.gateX,
      z:
        sz *
        (options.centering ? centeredOutletZ(CENTERED_OUTLET.gateX) : 0.16787),
    };
    const angle = -Math.atan2(forward.z, forward.x);
    const orientation = {
      x: 0,
      y: Math.sin(angle / 2),
      z: 0,
      w: Math.cos(angle / 2),
    };
    this.holding = {
      x: sx * CENTERED_OUTLET.holdingX,
      y: 0.162,
      z:
        sz *
        (options.centering ? centeredOutletZ(CENTERED_OUTLET.holdingX) : 0.164),
    };
    this.gate = new MeterGate(
      world,
      { ...gate, y: 0.164 },
      orientation,
      { x: 0.004, y: 0.025, z: 0.0195 },
      0.06,
      0.1,
    );
    // A short physical floor plate supports the stopped ball at the throat.
    if (options.centering) {
      const supports: RAPIER.Collider[] = [];
      for (const sign of [-1, 1]) {
        const vertices: number[] = [];
        for (const x of [
          -CENTERED_OUTLET.supportHalfLength,
          CENTERED_OUTLET.supportHalfLength,
        ])
          for (const z of [0, sign * 0.017])
            vertices.push(x, 0.15 * Math.abs(z), z, x, -0.003, z);
        const shape = RAPIER.ColliderDesc.convexHull(
          Float32Array.from(vertices),
        );
        if (!shape) throw new Error("Invalid booster centering support");
        supports.push(
          world.createCollider(
            shape
              .setTranslation(
                sx * CENTERED_OUTLET.supportX,
                0.141,
                sz * centeredOutletZ(CENTERED_OUTLET.supportX),
              )
              .setRotation(orientation)
              .setFriction(0.02),
          ),
        );
      }
      this.supports = supports;
      this.support = supports[0];
    } else {
      this.support = world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.04, 0.002, 0.019)
          .setTranslation(sx * 0.49, 0.1365, sz * 0.16)
          .setRotation(orientation)
          .setFriction(0.02),
      );
      this.supports = [this.support];
    }
    this.pusher = new PocketPusher(world, this.holding, forward, 1, {
      parkAbove: true,
      halfWidth: 0.006,
      stroke: 0.06,
      driveSpeed: speed,
    });
    this.pusher.collider.setFriction(0);
    this.pusher.collider.setFrictionCombineRule(
      RAPIER.CoefficientCombineRule.Min,
    );
    this.pusher.collider.setRestitution(0);
    this.pusher.collider.setRestitutionCombineRule(
      RAPIER.CoefficientCombineRule.Min,
    );
  }
  step(
    dt: number,
    tick: number,
    balls: readonly Ball[],
    targetId: string,
  ): void {
    if (this.phase === "done" || this.phase === "fault") return;
    if (this.awaitingPhysics) {
      this.fail("Booster step was not completed");
      return;
    }
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 480 + 1e-8 ||
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      tick < this.lastTick ||
      new Set(balls.map((b) => b.id)).size !== balls.length
    ) {
      this.fail("Invalid booster step");
      throw new RangeError(this.fault!);
    }
    if (
      new Set(balls.map((ball) => ball.body)).size !== balls.length ||
      new Set(balls.map((ball) => ball.collider)).size !== balls.length ||
      balls.some(
        (ball) =>
          !isCenteredBall(this.world, ball, true) ||
          !ball.body.isEnabled() ||
          !ball.collider.isEnabled() ||
          !hasFiniteBallMotion(ball.body),
      )
    ) {
      this.fail("Invalid booster ball");
      return;
    }
    if (!this.watching) {
      this.watch.begin(tick);
      this.watching = true;
    }
    const priorPhase = this.phase;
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
    const target = balls.findIndex((b) => b.id === targetId);
    if (target < 0) {
      this.fail("Booster target missing");
      return;
    }
    const selected = balls[target];
    if (!this.target)
      this.target = {
        id: selected.id,
        body: selected.body,
        collider: selected.collider,
      };
    else if (
      this.target.id !== selected.id ||
      this.target.body !== selected.body ||
      this.target.collider !== selected.collider
    ) {
      this.fail("Booster target changed");
      return;
    }
    this.previous = selected.body.translation();
    this.awaitingPhysics = true;
    this.gate.step(dt, sweeps);
    this.strokeBefore = this.pusher.phase === "driving";
    this.pusherBefore = this.pusher.forwardPosition;
    this.pusher.step(dt, sweeps, sweeps[target]);
    const p = selected.body.translation(),
      v = selected.body.linvel(),
      spin = selected.body.angvel();
    const settled =
      Math.hypot(p.x - this.holding.x, p.z - this.holding.z) < 0.0118 &&
      Math.abs(p.y - (this.holding.y - 0.011)) < 0.004 &&
      Math.hypot(v.x, v.y, v.z) < 0.003 &&
      Math.hypot(spin.x, spin.z) * 0.0135 < 0.003 &&
      Math.abs(spin.y) * 0.0135 < 0.08;
    let supported = false;
    if (this.phase === "waiting" && settled)
      this.world.contactPairsWith(selected.collider, (other) => {
        const parent = other.parent();
        if (
          supported ||
          !other.isValid() ||
          !other.isEnabled() ||
          other.isSensor() ||
          (parent &&
            (!parent.isValid() || !parent.isEnabled() || !parent.isFixed())) ||
          !compatibleGroups(
            other.collisionGroups(),
            selected.collider.collisionGroups(),
          ) ||
          !compatibleGroups(
            other.solverGroups(),
            selected.collider.solverGroups(),
          )
        )
          return;
        // The physics pair can outlive a moved collider for one microstep.
        // Confirm its current geometry before trusting any cached impulse.
        const otherPose = currentColliderPose(other);
        const ballPose = currentColliderPose(selected.collider);
        if (!otherPose || !ballPose) return;
        const forward = other.shape.contactShape(
          otherPose.position,
          otherPose.rotation,
          selected.collider.shape,
          ballPose.position,
          ballPose.rotation,
          0.00005,
        );
        const reverse = selected.collider.shape.contactShape(
          ballPose.position,
          ballPose.rotation,
          other.shape,
          otherPose.position,
          otherPose.rotation,
          0.00005,
        );
        if (
          !forward ||
          !reverse ||
          !Number.isFinite(forward.distance) ||
          !Number.isFinite(reverse.distance) ||
          forward.distance > 0.00005 ||
          reverse.distance > 0.00005 ||
          forward.normal1.y <= 0.5 ||
          reverse.normal1.y >= -0.5 ||
          ![
            forward.normal1.x,
            forward.normal1.y,
            forward.normal1.z,
            reverse.normal1.x,
            reverse.normal1.y,
            reverse.normal1.z,
          ].every(Number.isFinite) ||
          forward.normal1.x * reverse.normal1.x +
            forward.normal1.y * reverse.normal1.y +
            forward.normal1.z * reverse.normal1.z >=
            -0.95
        )
          return;
        this.world.contactPair(
          other,
          selected.collider,
          (manifold, flipped) => {
            const normal = manifold.normal(),
              upward = normal.y * (flipped ? -1 : 1);
            if (upward < 0.5 || !manifold.numSolverContacts()) return;
            for (let i = 0; i < manifold.numContacts(); i++)
              if (manifold.contactImpulse(i) > 1e-5) supported = true;
          },
        );
        // Rapier can maintain a real resting contact on a trimesh without
        // exposing solver impulses for that pair. In that case require an
        // actual non-separated contact from both geometric queries.
        if (!supported && forward.distance <= 0 && reverse.distance <= 0)
          supported = true;
      });
    if (
      !this.progressReference ||
      Math.hypot(
        p.x - this.progressReference.x,
        p.y - this.progressReference.y,
        p.z - this.progressReference.z,
      ) >= 0.001
    ) {
      this.progressReference = p;
      this.progressSinceWatch = true;
    }
    const currentPusher = this.pusher.body.translation(),
      currentGate = this.gate.openness;
    if (
      !this.hardwareReference ||
      Math.abs(currentGate - this.hardwareReference.gate) * this.gate.travel >=
        0.001 ||
      Math.hypot(
        currentPusher.x - this.hardwareReference.pusher.x,
        currentPusher.y - this.hardwareReference.pusher.y,
        currentPusher.z - this.hardwareReference.pusher.z,
      ) >= 0.001
    ) {
      this.hardwareReference = { gate: currentGate, pusher: currentPusher };
      this.progressSinceWatch = true;
    }
    // Spin about the support normal does not roll the ball across the plate.
    // Bound it separately so a nearly stationary sphere can still settle.
    if (this.phase === "waiting") {
      this.stableSteps = settled && supported ? this.stableSteps + 1 : 0;
    }
    if (this.phase === "waiting" && this.stableSteps >= Math.round(0.1 / dt)) {
      this.pusher.align({ x: p.x, y: this.holding.y, z: p.z });
      this.pusher.stage();
      this.phase = "staging";
    } else if (this.phase === "staging" && this.pusher.phase === "staged") {
      this.gate.requestOpen(true);
      this.phase = "opening";
    } else if (this.phase === "opening" && this.gate.openness > 0.999) {
      this.pusher.drive();
      this.phase = "driving";
    } else if (this.phase === "driving" && this.pusher.phase === "parked") {
      this.gate.requestOpen(false);
      this.phase = "closing";
    } else if (this.phase === "closing" && this.gate.openness < 0.001) {
      if (this.contacted && this.crossed) {
        this.phase = "done";
        this.watch.end();
      } else {
        this.fail("Booster did not confirm contact and outlet crossing");
      }
    }
    if (this.phase !== priorPhase) this.progressSinceWatch = true;
    if (
      this.phase !== "done" &&
      this.fault === null &&
      tick !== this.lastTick
    ) {
      const event = this.watch.advance(tick, this.progressSinceWatch);
      this.progressSinceWatch = false;
      if (event.search) this.searchRequested = true;
      if (event.recovery) this.fail("Booster did not make progress");
    }
    this.lastTick = tick;
  }
  /** Confirm an actual striker contact and a forward crossing at the outlet. */
  afterStep(world: RAPIER.World, target: Ball): void {
    if (this.phase === "fault" || this.phase === "done") return;
    if (!this.awaitingPhysics || !this.previous) {
      this.fail("Unexpected booster completion");
      return;
    }
    if (
      world !== this.world ||
      !this.target ||
      target.id !== this.target.id ||
      target.body !== this.target.body ||
      target.collider !== this.target.collider ||
      !isCenteredBall(world, target, true) ||
      !target.body.isEnabled() ||
      !target.collider.isEnabled() ||
      !hasFiniteBallMotion(target.body)
    ) {
      this.fail("Booster target changed");
      return;
    }
    this.awaitingPhysics = false;
    if (
      this.strokeBefore &&
      this.pusher.forwardPosition > this.pusherBefore + 1e-7
    )
      world.contactPair(this.pusher.collider, target.collider, (manifold) => {
        for (let i = 0; i < manifold.numContacts(); i++)
          if (manifold.contactImpulse(i) > 1e-5) this.contacted = true;
      });
    const p = target.body.translation();
    const v = target.body.linvel();
    if (
      this.mouth
        ? this.mouth.observe(this.previous, p, this.contacted)
        : this.contacted &&
          this.previous.x * this.sx < 0.52 &&
          p.x * this.sx >= 0.52 &&
          v.x * this.sx > 0 &&
          p.z * this.sz > 0.14 &&
          p.z * this.sz < 0.22 &&
          p.y > 0.08 &&
          p.y < 0.2
    )
      this.crossed = true;
  }
  private fail(message: string): void {
    this.fault = message;
    this.phase = "fault";
    this.awaitingPhysics = false;
    this.gate.hold();
    this.gate.body.setNextKinematicTranslation(this.gate.body.translation());
    this.pusher.body.setNextKinematicTranslation(
      this.pusher.body.translation(),
    );
  }
}
