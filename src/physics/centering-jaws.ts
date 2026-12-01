import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { BallSweep } from "./meter-gate";
import { sweptBox } from "./swept-box";
import { PlanarFrame } from "./planar-frame";
import { replayBody } from "./replay-body";

type Phase =
  "open" | "closing" | "closed" | "lifting" | "raised" | "lowering" | "opening";
type Pose = { position: THREE.Vector3; rotation: THREE.Quaternion };

/** Two low-speed padded jaws; callers must hold upstream traffic. */
export class CenteringJaws {
  readonly bodies: RAPIER.RigidBody[] = [];
  readonly colliders: RAPIER.Collider[] = [];
  private phaseValue: Phase = "open";
  private fraction = 0;
  private pressureTime = 0;
  private pressureEnabled = false;
  private pending: { fraction: number; poses: Pose[] } | null = null;
  private readonly length = Math.hypot(0.062, 0.0095);
  constructor(
    world: RAPIER.World,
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
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(this.length / 2, 0.05, 0.002)
          .setFriction(0.15)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setRestitution(0)
          .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min),
        body,
      );
      this.bodies.push(body);
      this.colliders.push(collider);
    }
  }
  get phase(): Phase {
    this.sync();
    return this.phaseValue;
  }
  replayState() {
    return {
      phase: this.phaseValue,
      fraction: this.fraction,
      pressureTime: this.pressureTime,
      pressureEnabled: this.pressureEnabled,
      pending: this.pending
        ? {
            fraction: this.pending.fraction,
            poses: this.pending.poses.map(({ position, rotation }) => ({
              position: { x: position.x, y: position.y, z: position.z },
              rotation: {
                x: rotation.x,
                y: rotation.y,
                z: rotation.z,
                w: rotation.w,
              },
            })),
          }
        : null,
      bodies: this.bodies.map(replayBody),
    };
  }
  setSpinBrake(enabled: boolean): void {
    if (enabled && !this.pressureEnabled) this.pressureTime = 0;
    this.pressureEnabled = enabled;
  }
  get brakeSettled(): boolean {
    const neutral = this.poses(1, 0);
    return this.bodies.every((body, i) => {
      const p = body.translation();
      return (
        Math.hypot(
          p.x - neutral[i].position.x,
          p.y - neutral[i].position.y,
          p.z - neutral[i].position.z,
        ) < 0.00001
      );
    });
  }
  close(): void {
    this.begin("open", "closing");
  }
  lift(): void {
    this.begin("closed", "lifting");
  }
  lower(): void {
    this.begin("raised", "lowering");
  }
  open(): void {
    this.begin("closed", "opening");
  }
  private begin(expected: Phase, next: Phase): void {
    if (this.phase !== expected)
      throw new Error(`Jaws cannot ${next} from ${this.phase}`);
    if ((next === "lifting" || next === "opening") && !this.brakeSettled)
      throw new Error("Spin brake must return to neutral");
    this.phaseValue = next;
    this.fraction = 0;
    this.pending = null;
  }
  private poses(angle: number, rise: number): Pose[] {
    return [-1, 1].map((side) => {
      // At rest the inner faces meet a centered 27 mm ball without overlap.
      const x1 = -0.117,
        z = side * (0.025 - 0.0095 * angle);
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
    const targetHeld = (ball: (typeof localBalls)[number]): boolean =>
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
        0.15;
    if (this.phaseValue === "closed") {
      if (!this.pressureEnabled && this.brakeSettled) return false;
      // Rigid pads use a bounded, low-speed compression cycle. This remains
      // a laboratory brake; it is not a compliant spring contact model.
      const intruder = localBalls.some(
        (ball) =>
          !targetHeld(ball) &&
          sweptBox(
            { ...ball, radius: ball.radius + 0.005 },
            { x: -0.122, y: -0.01, z: -0.03 },
            { x: -0.05, y: 0.11, z: 0.03 },
          ),
      );
      const pressAllowed =
        this.pressureEnabled &&
        !!localTarget &&
        targetHeld(localTarget) &&
        !intruder;
      if (pressAllowed) this.pressureTime = (this.pressureTime + dt) % 0.15;
      const triangle = 1 - Math.abs((2 * this.pressureTime) / 0.15 - 1);
      // Smooth the turning points so the motor does not reverse velocity
      // instantaneously against a captured ball.
      const pressure = pressAllowed
        ? 0.00025 * triangle * triangle * (3 - 2 * triangle)
        : 0;
      const poses = this.poses(1 + pressure / 0.0095, 0);
      if (!pressAllowed) {
        // Back off toward neutral if it is safe. Check the outward leading
        // faces separately so a ball between the pads cannot keep them shut.
        const blocked = this.bodies.some((body, i) => {
          const current = this.frame.toLocal(body.translation());
          const end = this.frame.toLocal(poses[i].position);
          const side = i === 0 ? -1 : 1;
          const a = current.z + side * 0.002,
            b = end.z + side * 0.002;
          if (Math.abs(a - b) < 1e-9) return false;
          return localBalls.some((ball) =>
            sweptBox(
              { ...ball, radius: ball.radius + 0.0001 },
              { x: -0.122, y: -0.01, z: Math.min(a, b) },
              { x: -0.05, y: 0.11, z: Math.max(a, b) },
            ),
          );
        });
        if (blocked) return true;
      }
      this.bodies.forEach((body, i) => {
        const current = new THREE.Vector3().copy(body.translation());
        const delta = poses[i].position.clone().sub(current);
        if (delta.length() > 0.016 * dt) delta.setLength(0.016 * dt);
        body.setNextKinematicTranslation(current.add(delta));
      });
      return false;
    }
    if (["open", "raised"].includes(this.phaseValue)) return false;
    this.pending = null;
    const fraction = Math.min(1, this.fraction + dt / 0.2);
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
      if (closing && targetHeld(ball)) return false;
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
    if (blocked) return true;
    this.bodies.forEach((body, i) => {
      const pose = poses[i];
      body.setNextKinematicTranslation(pose.position);
      body.setNextKinematicRotation(pose.rotation);
    });
    this.pending = { fraction, poses };
    return false;
  }
}
