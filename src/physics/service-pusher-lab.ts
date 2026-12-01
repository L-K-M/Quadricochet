import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { BallSweep } from "./meter-gate";
import { sweptBox } from "./swept-box";
import { replayBody } from "./replay-body";
import { noPendingTranslation } from "./ball-identity";

type Phase =
  "parked" | "staging" | "staged" | "driving" | "retracting" | "parking";

/** Experimental physical striker constrained to the sloped service floor. */
export class ServicePusherLab {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private readonly forward: THREE.Vector3;
  private readonly up: THREE.Vector3;
  private readonly side: THREE.Vector3;
  private readonly staged: THREE.Vector3;
  private readonly parked: THREE.Vector3;
  private readonly driven: THREE.Vector3;
  private state: Phase = "parked";
  private unsteppedStageStart: THREE.Vector3 | null = null;
  constructor(
    world: RAPIER.World,
    holding: THREE.Vector3,
    direction: THREE.Vector3,
    normal: THREE.Vector3,
    stroke = 0.13,
  ) {
    if (
      ![
        holding.x,
        holding.y,
        holding.z,
        direction.x,
        direction.y,
        direction.z,
        normal.x,
        normal.y,
        normal.z,
        stroke,
      ].every(Number.isFinite) ||
      stroke <= 0
    )
      throw new RangeError("Invalid service pusher basis");
    this.up = normal.clone().normalize();
    this.forward = direction
      .clone()
      .addScaledVector(this.up, -direction.dot(this.up))
      .normalize();
    if (this.forward.lengthSq() < 0.99 || this.up.lengthSq() < 0.99)
      throw new RangeError("Invalid service pusher basis");
    this.side = new THREE.Vector3()
      .crossVectors(this.forward, this.up)
      .normalize();
    this.staged = holding.clone().addScaledVector(this.forward, -0.027);
    this.parked = this.staged
      .clone()
      .addScaledVector(this.up, 0.08)
      .addScaledVector(this.forward, -0.03);
    this.driven = this.staged.clone().addScaledVector(this.forward, stroke);
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(this.forward, this.up, this.side),
    );
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(this.parked.x, this.parked.y, this.parked.z)
        .setRotation(rotation),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.004, 0.015, 0.01),
      this.body,
    );
  }
  get phase(): Phase {
    return this.state;
  }
  get forwardPosition(): number {
    const p = this.body.translation();
    return p.x * this.forward.x + p.y * this.forward.y + p.z * this.forward.z;
  }
  replayState() {
    return {
      phase: this.state,
      body: replayBody(this.body),
      unsteppedStageStart: this.unsteppedStageStart
        ? {
            x: this.unsteppedStageStart.x,
            y: this.unsteppedStageStart.y,
            z: this.unsteppedStageStart.z,
          }
        : null,
    };
  }
  stage(): void {
    if (this.state !== "parked") throw new Error("Service pusher is busy");
    this.unsteppedStageStart = new THREE.Vector3().copy(
      this.body.translation(),
    );
    this.state = "staging";
  }
  rollbackUnsteppedStage(): void {
    if (this.state === "parked") return;
    const p = this.body.translation();
    if (
      this.state !== "staging" ||
      !this.unsteppedStageStart ||
      !noPendingTranslation(this.body) ||
      Math.hypot(
        p.x - this.unsteppedStageStart.x,
        p.y - this.unsteppedStageStart.y,
        p.z - this.unsteppedStageStart.z,
      ) > 0.0000001
    )
      throw new Error("Cannot roll back a moved service striker");
    this.state = "parked";
    this.unsteppedStageStart = null;
  }
  drive(): void {
    if (this.state !== "staged")
      throw new Error("Service pusher is not staged");
    this.state = "driving";
  }
  /** Begin a guarded withdrawal after the reserved ball has been removed. */
  withdrawAfterRemoval(): void {
    this.unsteppedStageStart = null;
    if (this.state === "driving") this.state = "retracting";
    else if (this.state === "staging" || this.state === "staged")
      this.state = "parking";
  }
  step(dt: number, balls: readonly BallSweep[], target?: BallSweep): boolean {
    const current = new THREE.Vector3().copy(this.body.translation());
    this.body.setNextKinematicTranslation(current);
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 480 + 1e-8 ||
      (target && !balls.includes(target))
    )
      throw new RangeError("Invalid service pusher step");
    // Validate the complete traffic snapshot before a blocker can short-circuit
    // the sweep check or an idle actuator returns without moving.
    for (const ball of balls)
      if (
        ![
          ball.from.x,
          ball.from.y,
          ball.from.z,
          ball.to.x,
          ball.to.y,
          ball.to.z,
          ball.radius,
        ].every(Number.isFinite) ||
        ball.radius <= 0
      )
        throw new RangeError("Invalid ball sweep");
    if (this.state === "staging") this.unsteppedStageStart = null;
    if (this.state === "parked" || this.state === "staged") return false;
    const goal =
      this.state === "staging" || this.state === "retracting"
        ? this.staged
        : this.state === "driving"
          ? this.driven
          : this.parked;
    const delta = goal.clone().sub(current),
      distance = delta.length();
    if (distance < 1e-5) {
      this.state =
        this.state === "staging"
          ? "staged"
          : this.state === "driving"
            ? "retracting"
            : this.state === "retracting"
              ? "parking"
              : "parked";
      return false;
    }
    // Catch up only while there is over 22 mm of clearance beyond the ball
    // and striker faces. Return to the calibrated contact speed well before
    // impact; the full-stroke traffic guard below still applies at both speeds.
    const targetDistance = target
      ? new THREE.Vector3().copy(target.from).sub(current).dot(this.forward)
      : 0;
    const advance = Math.min(
      distance,
      (this.state === "driving" ? (targetDistance > 0.04 ? 0.4 : 0.2) : 0.5) *
        dt,
    );
    const local = (p: { x: number; y: number; z: number }) => {
      const d = new THREE.Vector3(p.x, p.y, p.z).sub(current);
      return { x: d.dot(this.forward), y: d.dot(this.up), z: d.dot(this.side) };
    };
    const end = local(goal);
    const blocked = balls.some((ball) => {
      const from = local(ball.from),
        to = local(ball.to);
      if (
        ball === target &&
        (this.state === "driving" || this.state === "retracting") &&
        from.x >= 0.004 + ball.radius - 0.001 &&
        to.x >= 0.004 + ball.radius - 0.001 &&
        (this.state === "driving"
          ? to.x >= 0.004 + advance && to.x >= from.x - 0.0001
          : to.x + advance >= from.x) &&
        Math.max(Math.abs(from.z), Math.abs(to.z)) <= 0.01 &&
        Math.max(Math.abs(from.y), Math.abs(to.y)) <= 0.015
      )
        return false;
      return sweptBox(
        { from, to, radius: ball.radius + 0.005 },
        {
          x: Math.min(0, end.x) - 0.004,
          y: Math.min(0, end.y) - 0.015,
          z: Math.min(0, end.z) - 0.01,
        },
        {
          x: Math.max(0, end.x) + 0.004,
          y: Math.max(0, end.y) + 0.015,
          z: Math.max(0, end.z) + 0.01,
        },
      );
    });
    if (blocked) return true;
    const next = current.addScaledVector(delta, advance / distance);
    this.body.setNextKinematicTranslation(next);
    return false;
  }
}
