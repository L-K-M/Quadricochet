import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { cornerFrame, cornerPoint } from "../table/corners";
import { sweptBox } from "./swept-box";
import { replayBody } from "./replay-body";
import {
  hasFiniteBallMotion,
  isCenteredBall,
  noPendingTranslation,
} from "./ball-identity";
import type { ServiceOverflowLab } from "./service-overflow-lab";

export type OverflowBall = {
  id: string;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
};

/** Longer travel only for the shield-passage chute geometry. */
export const CHUTE_OVERFLOW_STROKE = 0.06;

/** Experimental guarded contact striker for the raised service pocket. */
export class ServiceOverflowPusherLab {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private readonly frame;
  private readonly side: number;
  private readonly start: THREE.Vector3;
  private readonly forward: THREE.Vector3;
  private readonly normal: THREE.Vector3;
  private readonly lateral: THREE.Vector3;
  private requested = 0;
  private target: OverflowBall | null = null;
  readonly travel = 0.055;
  readonly speed = 0.2;

  constructor(readonly pocket: ServiceOverflowLab) {
    const { world, player } = pocket.tray;
    this.frame = cornerFrame(player);
    this.side = player === 1 || player === 3 ? 1 : -1;
    this.forward = new THREE.Vector3().copy(this.frame.inward);
    this.normal = new THREE.Vector3().copy(this.frame.normal);
    this.lateral = new THREE.Vector3().crossVectors(this.forward, this.normal);
    const { u, s, h } = pocket.layout;
    this.start = new THREE.Vector3().copy(
      cornerPoint(this.frame, u - 0.027, this.side * s, h),
    );
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(this.forward, this.normal, this.lateral),
    );
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(this.start.x, this.start.y, this.start.z)
        .setRotation(rotation),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.004, 0.01, 0.006),
      this.body,
    );
  }

  get position(): number {
    return new THREE.Vector3()
      .copy(this.body.translation())
      .sub(this.start)
      .dot(this.forward);
  }

  replayState() {
    return {
      body: replayBody(this.body),
      requested: this.requested,
      targetId: this.target?.id ?? null,
    };
  }

  get safeForGateClosure(): boolean {
    return (
      this.requested === 0 &&
      Math.abs(this.position) < 0.001 &&
      noPendingTranslation(this.body)
    );
  }

  begin(ball: OverflowBall, stroke = this.travel): void {
    const { world } = this.pocket.tray;
    if (this.target || !this.safeForGateClosure)
      throw new Error("Overflow striker is busy");
    if (
      !Number.isFinite(stroke) ||
      stroke < this.travel ||
      stroke > CHUTE_OVERFLOW_STROKE
    )
      throw new RangeError("Invalid overflow striker stroke");
    if (!this.pocket.gate.readyForStriker)
      throw new Error("Overflow gate must be open before driving");
    if (!isCenteredBall(world, ball, true) || !hasFiniteBallMotion(ball.body))
      throw new Error("Invalid overflow target");
    const p = new THREE.Vector3().copy(ball.body.translation());
    const delta = p.sub(new THREE.Vector3().copy(this.pocket.ballStart));
    const v = ball.body.linvel();
    if (
      Math.abs(delta.dot(this.forward)) > 0.008 ||
      Math.abs(delta.dot(this.normal)) > 0.008 ||
      Math.abs(delta.dot(this.lateral)) > 0.008 ||
      Math.hypot(v.x, v.y, v.z) > 0.05
    )
      throw new Error("Overflow target is not safely staged");
    this.target = { ...ball };
    this.requested = stroke;
  }

  requestRetraction(): void {
    this.requested = 0;
  }

  /** Only discard a striker reservation after that physical body is gone. */
  clearAfterRemoval(): void {
    if (
      this.target &&
      this.pocket.tray.world.getRigidBody(this.target.body.handle) ===
        this.target.body
    )
      throw new Error("Overflow target has not been removed");
    this.target = null;
    this.requested = 0;
  }

  finish(): void {
    if (!this.safeForGateClosure)
      throw new Error("Overflow striker has not retracted");
    this.target = null;
  }

  /** Supply every nearby ball; target identity is bound at begin(). */
  step(dt: number, balls: readonly OverflowBall[]): boolean {
    // A second call before the world steps must not leave an earlier command
    // armed if the new call rejects malformed or missing traffic.
    const current = new THREE.Vector3().copy(this.body.translation());
    this.body.setNextKinematicTranslation(current);
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 480 + 1e-8 ||
      new Set(balls.map((ball) => ball.id)).size !== balls.length
    )
      throw new RangeError("Invalid overflow pusher step");
    const world = this.pocket.tray.world;
    for (const ball of balls) {
      if (!isCenteredBall(world, ball, false))
        throw new RangeError("Invalid overflow ball");
    }
    if (
      this.target &&
      !balls.some(
        (ball) =>
          ball.id === this.target!.id &&
          ball.body === this.target!.body &&
          ball.collider === this.target!.collider,
      )
    )
      throw new Error("Reserved overflow target changed or disappeared");
    const sweeps = balls.map((ball) => {
      const from = ball.body.translation(),
        v = ball.body.linvel();
      if (![from.x, from.y, from.z, v.x, v.y, v.z].every(Number.isFinite))
        throw new RangeError("Invalid overflow ball motion");
      return {
        ball,
        from,
        to: {
          x: from.x + v.x * dt,
          y: from.y + v.y * dt,
          z: from.z + v.z * dt,
        },
        radius: 0.0135,
      };
    });
    const position = this.position;
    if (this.requested > position && !this.pocket.gate.readyForStriker)
      return true;
    const delta = Math.max(
      -this.speed * dt,
      Math.min(this.speed * dt, this.requested - position),
    );
    const remaining = this.requested - position;
    if (Math.abs(delta) < 1e-9) return false;
    const local = (p: { x: number; y: number; z: number }) => {
      const d = new THREE.Vector3(p.x, p.y, p.z).sub(current);
      return {
        x: d.dot(this.forward),
        y: d.dot(this.normal),
        z: d.dot(this.lateral),
      };
    };
    const blocked = sweeps.some((ball) => {
      const from = local(ball.from),
        to = local(ball.to);
      if (
        ball.ball.id === this.target?.id &&
        ball.ball.body === this.target.body &&
        delta > 0 &&
        from.x >= 0.004 + ball.radius - 0.001 &&
        to.x >= 0.004 + delta &&
        to.x >= from.x - 0.0001 &&
        Math.max(Math.abs(from.y), Math.abs(to.y)) <= 0.01 &&
        Math.max(Math.abs(from.z), Math.abs(to.z)) <= 0.006
      )
        return false;
      const drivenBallRadius =
        delta > 0 && ball.ball.id !== this.target?.id ? 0.0135 : 0;
      return sweptBox(
        { from, to, radius: ball.radius + 0.005 },
        {
          x: Math.min(0, remaining) - 0.004,
          y: -0.01 - drivenBallRadius,
          z: -0.006 - drivenBallRadius,
        },
        {
          x: Math.max(0, remaining) + 0.004 + 2 * drivenBallRadius,
          y: 0.01 + drivenBallRadius,
          z: 0.006 + drivenBallRadius,
        },
      );
    });
    if (blocked) return true;
    this.body.setNextKinematicTranslation(
      current.addScaledVector(this.forward, delta),
    );
    return false;
  }
}
