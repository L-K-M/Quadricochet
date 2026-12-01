import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { BallSweep } from "./meter-gate";
import { sweptBox } from "./swept-box";
import { PlanarFrame } from "./planar-frame";

type Phase =
  | "open"
  | "closing"
  | "closed"
  | "unloading"
  | "lifting"
  | "raised"
  | "lowering"
  | "recentering"
  | "opening";
type Pose = { position: THREE.Vector3; rotation: THREE.Quaternion };

/** Joint-driven alternative for physical brake experiments; not installed. */
export class JointCenteringJawsLab {
  readonly bodies: RAPIER.RigidBody[] = [];
  readonly colliders: RAPIER.Collider[] = [];
  readonly pads: RAPIER.RigidBody[] = [];
  readonly joints: RAPIER.PrismaticImpulseJoint[] = [];
  private phaseValue: Phase = "open";
  private fraction = 0;
  private pending: { fraction: number; poses: Pose[] } | null = null;
  private heldOffsets: number[] | null = null;
  private readonly length = Math.hypot(0.062, 0.0095);
  constructor(
    private readonly world: RAPIER.World,
    private readonly slope = 0,
    private readonly frame = new PlanarFrame(),
  ) {
    if (!Number.isFinite(slope) || Math.abs(slope) > 0.15)
      throw new RangeError("Invalid jaw slope");
    for (const pose of this.poses(0, 0)) {
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(pose.position.x, pose.position.y, pose.position.z)
          .setRotation(pose.rotation),
      );
      const pad = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(pose.position.x, pose.position.y, pose.position.z)
          .setRotation(pose.rotation)
          .setGravityScale(0)
          .setCanSleep(false),
      );
      pad.setAdditionalSolverIterations(16);
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(this.length / 2, 0.05, 0.002)
          .setMass(0.02)
          .setFriction(0.15)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setRestitution(0)
          .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min),
        pad,
      );
      const joint = world.createImpulseJoint(
        RAPIER.JointData.prismatic(
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 0, z: 1 },
        ),
        body,
        pad,
        true,
      );
      if (!(joint instanceof RAPIER.PrismaticImpulseJoint))
        throw new Error("Expected a prismatic jaw joint");
      joint.setLimits(-0.003, 0.003);
      joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
      joint.configureMotorPosition(0, 5000, 10);
      joint.setMotorMaxForce(0.7);
      this.bodies.push(body);
      this.pads.push(pad);
      this.colliders.push(collider);
      this.joints.push(joint);
    }
  }
  get phase(): Phase {
    this.sync();
    return this.phaseValue;
  }
  close(): void {
    this.begin("open", "closing");
  }
  lift(): void {
    this.begin("closed", "unloading");
  }
  lower(): void {
    this.begin("raised", "lowering");
  }
  open(): void {
    this.begin("closed", "recentering");
  }
  private begin(expected: Phase, next: Phase): void {
    if (this.phase !== expected)
      throw new Error(`Jaws cannot ${next} from ${this.phase}`);
    this.phaseValue = next;
    this.fraction = 0;
    this.pending = null;
  }
  private poses(angle: number, rise: number): Pose[] {
    return [-1, 1].map((side) => {
      const x1 = -0.117,
        z = side * (0.025 - 0.009 * angle);
      const along = new THREE.Vector3(
        Math.cos(this.slope),
        -Math.sin(this.slope),
        0,
      );
      const normal = new THREE.Vector3(
        Math.sin(this.slope),
        Math.cos(this.slope),
        0,
      );
      const anchor = new THREE.Vector3(x1, -Math.tan(this.slope) * x1, z);
      const localPosition = anchor
        .addScaledVector(along, this.length / 2)
        .addScaledVector(normal, 0.0505)
        .add(new THREE.Vector3(0, rise * 0.15, 0));
      const localRotation = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 0, 1),
        -this.slope,
      );
      const p = this.frame.toWorld(localPosition);
      return {
        position: new THREE.Vector3(p.x, p.y, p.z),
        rotation: this.frame.rotationToWorld(localRotation),
      };
    });
  }
  private sync(): void {
    if (!this.pending) return;
    const reached = this.bodies.every((body, index) => {
      const p = body.translation(),
        q = body.rotation(),
        target = this.pending!.poses[index];
      return (
        Math.hypot(
          p.x - target.position.x,
          p.y - target.position.y,
          p.z - target.position.z,
        ) < 1e-5 &&
        Math.abs(
          q.x * target.rotation.x +
            q.y * target.rotation.y +
            q.z * target.rotation.z +
            q.w * target.rotation.w,
        ) > 0.99999
      );
    });
    if (!reached) return;
    this.fraction = this.pending.fraction;
    this.pending = null;
    if (this.fraction >= 1) {
      this.phaseValue =
        this.phaseValue === "closing" || this.phaseValue === "lowering"
          ? "closed"
          : this.phaseValue === "lifting"
            ? "raised"
            : "open";
      this.fraction = 0;
    }
  }
  step(dt: number, balls: readonly BallSweep[], target?: BallSweep): boolean {
    this.sync();
    for (const body of this.bodies) {
      body.setNextKinematicTranslation(body.translation());
      body.setNextKinematicRotation(body.rotation());
    }
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 480 + 1e-8 ||
      (target && !balls.includes(target))
    )
      throw new RangeError("Invalid jaw step");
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
    const outsiderNear = localBalls.some(
      (ball) =>
        ball !== localTarget &&
        sweptBox(
          { ...ball, radius: ball.radius + 0.005 },
          { x: -0.122, y: -0.01, z: -0.035 },
          { x: -0.05, y: 0.26, z: 0.035 },
        ),
    );
    const targetTooFast =
      localTarget !== undefined &&
      Math.hypot(
        localTarget.to.x - localTarget.from.x,
        localTarget.to.y - localTarget.from.y,
        localTarget.to.z - localTarget.from.z,
      ) /
        dt >
        0.15 &&
      sweptBox(
        { ...localTarget, radius: localTarget.radius + 0.005 },
        { x: -0.122, y: -0.01, z: -0.035 },
        { x: -0.05, y: 0.26, z: 0.035 },
      );
    if (outsiderNear || targetTooFast) {
      this.holdMotors();
      return true;
    }
    const offsets = this.joints.map((_, index) => {
      const side = index === 0 ? -1 : 1;
      let targetOffset = 0;
      if (this.phaseValue === "closing" || this.phaseValue === "closed")
        targetOffset = -side * 0.002;
      else if (
        this.phaseValue === "unloading" ||
        this.phaseValue === "lifting" ||
        this.phaseValue === "raised" ||
        this.phaseValue === "lowering"
      )
        targetOffset = side * 0.001;
      return targetOffset;
    });
    const motorMovement = offsets.map((offset, index) => {
      const anchor = this.frame.toLocal(this.bodies[index].translation());
      const pad = this.frame.toLocal(this.pads[index].translation());
      return this.frame.vectorToWorld({
        x: 0,
        y: 0,
        z: offset - (pad.z - anchor.z),
      });
    });
    const coasting = this.pads.map((pad) => {
      const velocity = pad.linvel();
      return { x: velocity.x * dt, y: velocity.y * dt, z: velocity.z * dt };
    });
    if (this.fixedCollision(motorMovement) || this.fixedCollision(coasting)) {
      this.holdMotors();
      return true;
    }
    this.joints.forEach((joint, index) => {
      joint.configureMotorPosition(offsets[index], 5000, 10);
      joint.setMotorMaxForce(0.7);
    });
    if (this.phaseValue === "recentering") {
      this.heldOffsets = null;
      const centered = this.pads.every((pad, index) => {
        const anchor = this.frame.toLocal(this.bodies[index].translation());
        const position = this.frame.toLocal(pad.translation());
        return Math.abs(position.z - anchor.z) <= 0.0002;
      });
      if (centered) {
        this.phaseValue = "opening";
        this.fraction = 0;
      }
      return false;
    }
    if (this.phaseValue === "unloading") {
      this.heldOffsets = null;
      const unloaded = this.pads.every((pad, index) => {
        const side = index === 0 ? -1 : 1;
        const anchor = this.frame.toLocal(this.bodies[index].translation());
        const position = this.frame.toLocal(pad.translation());
        return side * (position.z - anchor.z) >= 0.0006;
      });
      if (unloaded) {
        this.phaseValue = "lifting";
        this.fraction = 0;
      }
      return false;
    }
    if (["open", "closed", "raised"].includes(this.phaseValue)) {
      this.heldOffsets = null;
      return false;
    }
    this.pending = null;
    const duration =
      this.phaseValue === "lifting" || this.phaseValue === "lowering"
        ? 0.8
        : 0.2;
    const fraction = Math.min(1, this.fraction + dt / duration);
    const closing = this.phaseValue === "closing",
      opening = this.phaseValue === "opening",
      lifting = this.phaseValue === "lifting";
    const angle = closing ? fraction : opening ? 1 - fraction : 1;
    const rise = lifting
      ? fraction
      : this.phaseValue === "lowering"
        ? 1 - fraction
        : 0;
    const poses = this.poses(angle, rise);
    const blocked = localBalls.some((ball) => {
      if (
        closing &&
        ball === localTarget &&
        ball.from.x >= -0.075 &&
        ball.from.x <= -0.058 &&
        ball.to.x >= -0.075 &&
        ball.to.x <= -0.058 &&
        ball.from.y >= 0 &&
        ball.to.y >= 0 &&
        ball.from.y <= 0.04 &&
        ball.to.y <= 0.04 &&
        Math.max(Math.abs(ball.from.z), Math.abs(ball.to.z)) <= 0.0115 &&
        Math.hypot(
          ball.to.x - ball.from.x,
          ball.to.y - ball.from.y,
          ball.to.z - ball.from.z,
        ) /
          dt <=
          0.15
      )
        return false;
      const margin = ball.radius + 0.005;
      if (closing || opening)
        return sweptBox(
          { ...ball, radius: margin },
          { x: -0.122, y: -0.01, z: -0.03 },
          { x: -0.05, y: 0.11, z: 0.03 },
        );
      const currentY = this.frame.toLocal(this.bodies[0].translation()).y,
        movement = this.frame.toLocal(poses[0].position).y - currentY;
      const face = currentY + Math.sign(movement) * 0.05;
      return sweptBox(
        { ...ball, radius: margin },
        { x: -0.122, y: Math.min(face, face + movement) - 0.004, z: -0.03 },
        { x: -0.05, y: Math.max(face, face + movement) + 0.004, z: 0.03 },
      );
    });
    // This laboratory guard only covers fixed colliders and translational casts;
    // moving hardware and the complete swept envelope still need integration tests.
    const anchorMovement = this.colliders.map((_, index) => {
      const current = this.bodies[index].translation();
      const next = poses[index].position;
      return {
        x: next.x - current.x,
        y: next.y - current.y,
        z: next.z - current.z,
      };
    });
    if (blocked || this.fixedCollision(anchorMovement)) {
      this.holdMotors();
      return true;
    }
    this.heldOffsets = null;
    this.bodies.forEach((body, i) => {
      const pose = poses[i];
      body.setNextKinematicTranslation(pose.position);
      body.setNextKinematicRotation(pose.rotation);
    });
    this.pending = { fraction, poses };
    return false;
  }

  private fixedCollision(
    movements: readonly { x: number; y: number; z: number }[],
  ): boolean {
    let fixedObstacle = false;
    this.colliders.forEach((pad, index) => {
      this.world.forEachCollider((other) => {
        const parent = other.parent();
        if (
          fixedObstacle ||
          other.handle === pad.handle ||
          other.isSensor() ||
          (parent && !parent.isFixed())
        )
          return;
        if (
          pad.castCollider(
            movements[index],
            other,
            { x: 0, y: 0, z: 0 },
            0.0001,
            1,
            true,
          )
        )
          fixedObstacle = true;
      });
    });
    return fixedObstacle;
  }

  holdMotors(): void {
    this.heldOffsets ??= this.joints.map((_, index) => {
      const anchor = this.frame.toLocal(this.bodies[index].translation());
      const pad = this.frame.toLocal(this.pads[index].translation());
      return pad.z - anchor.z;
    });
    this.joints.forEach((joint, index) => {
      joint.configureMotorPosition(this.heldOffsets![index], 5000, 10);
      joint.setMotorMaxForce(0.7);
    });
  }
}
