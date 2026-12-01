import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { FlipperMotion } from "./flipper";
import { cornerPoint, type CornerFrame } from "../table/corners";
import { crownGradient, crownHeight } from "../table/crown";
import { replayBody } from "./replay-body";

/** Position-based convex flipper; geometry and pose follow a corner tangent plane. */
export class KinematicFlipper {
  readonly body: RAPIER.RigidBody;
  readonly colliders: readonly RAPIER.Collider[];
  readonly motion: FlipperMotion;
  readonly pivot: THREE.Vector3;
  private readonly normal: THREE.Vector3;
  private readonly rest: THREE.Vector3;
  private readonly length: number;
  private readonly rotationSign: number;
  constructor(
    world: RAPIER.World,
    frame: CornerFrame,
    side: "left" | "right",
    upper = false,
    microsteps = 2,
  ) {
    this.motion = new FlipperMotion(microsteps);
    const left = side === "left";
    this.length = upper ? 0.07 : 0.085;
    this.rotationSign = left ? 1 : -1;
    const point = cornerPoint(
      frame,
      upper ? 0.35 : 0.11,
      (left ? -1 : 1) * (upper ? 0.14 : 0.1086),
    );
    const gradient = crownGradient(point.x, point.z);
    this.normal = new THREE.Vector3(-gradient.x, 1, -gradient.z).normalize();
    this.pivot = new THREE.Vector3(
      point.x,
      crownHeight(point.x, point.z),
      point.z,
    ).addScaledVector(this.normal, 0.014);
    const inward = new THREE.Vector3(
      frame.inward.x,
      frame.inward.y,
      frame.inward.z,
    )
      .projectOnPlane(this.normal)
      .normalize();
    const right = new THREE.Vector3()
      .crossVectors(inward, this.normal)
      .normalize();
    this.rest = inward
      .multiplyScalar(upper ? Math.sin(Math.PI / 12) : -0.5)
      .add(
        right.multiplyScalar(
          (left ? 1 : -1) * (upper ? Math.cos(Math.PI / 12) : Math.sqrt(3) / 2),
        ),
      )
      .normalize();
    const pose = this.pose(0);
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(pose.position.x, pose.position.y, pose.position.z)
        .setRotation(pose.rotation),
    );
    const radius = 0.0125;
    this.colliders = [
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(
          this.length / 2,
          0.01,
          radius,
        ).setCollisionGroups(0x00020001),
        this.body,
      ),
      world.createCollider(
        RAPIER.ColliderDesc.ball(radius)
          .setTranslation(-this.length / 2, 0, 0)
          .setCollisionGroups(0x00020001),
        this.body,
      ),
      world.createCollider(
        RAPIER.ColliderDesc.ball(radius)
          .setTranslation(this.length / 2, 0, 0)
          .setCollisionGroups(0x00020001),
        this.body,
      ),
    ];
  }
  setPressed(pressed: boolean): void {
    this.motion.setPressed(pressed);
  }
  replayState() {
    return { motion: this.motion.replayState(), body: replayBody(this.body) };
  }
  advance(): void {
    const pose = this.pose(this.motion.step());
    this.body.setNextKinematicTranslation(pose.position);
    this.body.setNextKinematicRotation(pose.rotation);
  }
  private pose(angle: number): {
    position: THREE.Vector3;
    rotation: THREE.Quaternion;
  } {
    const axis = this.rest
      .clone()
      .applyAxisAngle(this.normal, angle * this.rotationSign)
      .normalize();
    const z = new THREE.Vector3().crossVectors(axis, this.normal).normalize();
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(axis, this.normal, z),
    );
    return {
      position: this.pivot.clone().addScaledVector(axis, this.length / 2),
      rotation,
    };
  }
}
