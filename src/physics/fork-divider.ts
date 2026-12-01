import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { BallSweep } from "./meter-gate";
import { sweptBox } from "./swept-box";
import { PlanarFrame } from "./planar-frame";

type Pose = { position: THREE.Vector3; rotation: THREE.Quaternion };
/** A pivoting physical divider; the downstream end stays at the split. */
export class ForkDivider {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private fraction = 0;
  private requested = 0;
  private pending: { fraction: number; pose: Pose } | null = null;
  constructor(
    world: RAPIER.World,
    private readonly slope: number,
    private readonly frame = new PlanarFrame(),
    private readonly hingeX = 0.25,
    private readonly length = 0.25,
    private readonly spread = 0.08,
    initiallyOpen = false,
  ) {
    if (!Number.isFinite(slope) || Math.abs(slope) > 0.15)
      throw new RangeError("Invalid divider slope");
    this.fraction = initiallyOpen ? 1 : 0;
    this.requested = this.fraction;
    const pose = this.pose(this.fraction);
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(pose.position.x, pose.position.y, pose.position.z)
        .setRotation(pose.rotation),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(this.length / 2, 0.05, 0.003)
        .setFriction(0.02)
        .setRestitution(0.3),
      this.body,
    );
  }
  private pose(fraction: number): Pose {
    const normal = new THREE.Vector3(
      Math.sin(this.slope),
      Math.cos(this.slope),
      0,
    );
    const direction = new THREE.Vector3(
      Math.cos(this.slope),
      -Math.sin(this.slope),
      this.spread * (1 - 2 * fraction),
    ).normalize();
    const lateral = new THREE.Vector3()
      .crossVectors(direction, normal)
      .normalize();
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(direction, normal, lateral),
    );
    const hinge = new THREE.Vector3(
      this.hingeX,
      -Math.tan(this.slope) * this.hingeX,
      0,
    ).addScaledVector(normal, 0.0505);
    const local = hinge.addScaledVector(direction, -this.length / 2);
    const position = this.frame.toWorld(local);
    return {
      position: new THREE.Vector3(position.x, position.y, position.z),
      rotation: this.frame.rotationToWorld(rotation),
    };
  }
  private sync(): void {
    if (!this.pending) return;
    const p = this.body.translation(),
      q = this.body.rotation(),
      target = this.pending.pose;
    if (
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
    ) {
      this.fraction = this.pending.fraction;
      this.pending = null;
    }
  }
  get openness(): number {
    this.sync();
    return this.fraction;
  }
  requestOpen(open: boolean): void {
    this.requested = open ? 1 : 0;
  }
  hold(): void {
    this.requested = this.openness;
  }
  step(dt: number, balls: readonly BallSweep[]): boolean {
    this.sync();
    this.body.setNextKinematicTranslation(this.body.translation());
    this.body.setNextKinematicRotation(this.body.rotation());
    if (!Number.isFinite(dt) || dt <= 0 || dt > 1 / 480 + 1e-8)
      throw new RangeError("Invalid divider timestep");
    for (const { from, to, radius } of balls)
      if (
        ![from.x, from.y, from.z, to.x, to.y, to.z, radius].every(
          Number.isFinite,
        ) ||
        radius <= 0
      )
        throw new RangeError("Invalid ball sweep");
    if (Math.abs(this.fraction - this.requested) < 1e-9) return false;
    this.pending = null;
    const blocked = balls.some((ball) =>
      sweptBox(
        {
          from: this.frame.toLocal(ball.from),
          to: this.frame.toLocal(ball.to),
          radius: ball.radius + 0.005,
        },
        {
          x: this.hingeX - this.length - 0.015,
          y: -0.04,
          z: -Math.max(0.035, this.spread * this.length + 0.01),
        },
        {
          x: this.hingeX + 0.015,
          y: 0.14,
          z: Math.max(0.035, this.spread * this.length + 0.01),
        },
      ),
    );
    if (blocked) return true;
    const next =
      this.requested > this.fraction
        ? Math.min(this.requested, this.fraction + dt / 0.1)
        : Math.max(this.requested, this.fraction - dt / 0.1);
    const pose = this.pose(next);
    this.body.setNextKinematicTranslation(pose.position);
    this.body.setNextKinematicRotation(pose.rotation);
    this.pending = { fraction: next, pose };
    return false;
  }
  /** Position of the divider's centerline at a given x in its settled pose. */
  centerZ(x: number): number {
    const direction = new THREE.Vector3(
      Math.cos(this.slope),
      -Math.sin(this.slope),
      this.spread * (1 - 2 * this.openness),
    ).normalize();
    return ((x - this.hingeX) * direction.z) / direction.x;
  }
}
