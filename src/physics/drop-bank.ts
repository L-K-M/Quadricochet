import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { crownGradient, crownHeight } from "../table/crown";
import { cornerFrame, cornerPoint } from "../table/corners";
import { TargetBank } from "../mechanisms/targets";
import { replayBody } from "./replay-body";
interface Target {
  readonly id: string;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly origin: THREE.Vector3;
  readonly normal: THREE.Vector3;
  progress: number;
}
/**
 * Seat-local bank row. Launches from the neighbouring corner leave its
 * shooter lane and cross this corner's open play along u = 0.48 to 0.52,
 * and this corner's own launches run along s = 0.26; the row sits uphill
 * of the first path and inside the second, so neither launch stops dead
 * on a target and rolls back to the lane mouths.
 */
const BANK_U = 0.56;
const BANK_S = 0.065;
const BANK_STEP = 0.045;
/** Three shared moving targets, driven only by confirmed ball impacts. */
export class DropBank {
  readonly targets: Target[] = [];
  readonly state = new TargetBank();
  private resetting = false;
  constructor(
    private readonly world: RAPIER.World,
    readonly player: PlayerId,
  ) {
    const frame = cornerFrame(player),
      side = player === 1 || player === 3 ? 1 : -1;
    for (let i = 0; i < 3; i++) {
      const p = cornerPoint(frame, BANK_U, side * (BANK_S + i * BANK_STEP));
      const gradient = crownGradient(p.x, p.z),
        y = new THREE.Vector3(-gradient.x, 1, -gradient.z).normalize();
      const x = new THREE.Vector3(frame.right.x, frame.right.y, frame.right.z)
          .projectOnPlane(y)
          .normalize(),
        z = new THREE.Vector3().crossVectors(x, y);
      const q = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(x, y, z),
      );
      const origin = new THREE.Vector3(
        p.x,
        crownHeight(p.x, p.z),
        p.z,
      ).addScaledVector(y, 0.022);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(origin.x, origin.y, origin.z)
          .setRotation(q),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.0125, 0.018, 0.006).setCollisionGroups(
          0x00020001,
        ),
        body,
      );
      this.targets.push({
        id: `target-${player}-${i}`,
        body,
        collider,
        origin,
        normal: y,
        progress: 0,
      });
    }
  }
  contacts(
    world: RAPIER.World,
    balls: readonly { id: string; collider: RAPIER.Collider }[],
  ): { featureId: string; ballId: string }[] {
    const events: { featureId: string; ballId: string }[] = [];
    this.targets.forEach((target, index) => {
      if (this.state.state(index) !== "up") return;
      for (const ball of balls)
        world.contactPair(target.collider, ball.collider, (manifold) => {
          let impulse = 0;
          for (let i = 0; i < manifold.numContacts(); i++)
            impulse += Math.max(0, manifold.contactImpulse(i));
          if (impulse > 0.001)
            events.push({ featureId: target.id, ballId: ball.id });
        });
    });
    return events;
  }
  replayState() {
    return {
      player: this.player,
      resetting: this.resetting,
      logic: this.state.replayState(),
      targets: this.targets.map((target) => ({
        id: target.id,
        progress: target.progress,
        body: replayBody(target.body),
      })),
    };
  }
  knock(featureId: string, tick: number): { accepted: boolean; bank: boolean } {
    const index = this.targets.findIndex((t) => t.id === featureId);
    if (index < 0) throw new Error("Unknown target");
    return this.state.knock(index, tick);
  }
  step(
    tick: number,
    balls: readonly { x: number; y: number; z: number }[],
  ): boolean {
    const clear = balls.every((ball) =>
      this.targets.every(
        (target) =>
          target.origin.distanceTo(new THREE.Vector3(ball.x, ball.y, ball.z)) >
          0.09,
      ),
    );
    const startedReset = !this.resetting && this.state.beginReset(tick, clear);
    if (startedReset) this.resetting = true;
    this.targets.forEach((target, index) => {
      const state = this.state.state(index);
      if (state === "dropping")
        target.progress = Math.min(
          1,
          target.progress + this.world.timestep / 0.1,
        );
      else if (state === "resetting" && clear)
        target.progress = Math.max(
          0,
          target.progress - this.world.timestep / 0.1,
        );
      const p = target.origin
        .clone()
        .addScaledVector(target.normal, -0.045 * target.progress);
      target.body.setNextKinematicTranslation(p);
      if (state === "dropping" && target.progress === 1)
        this.state.finishDrop(index);
    });
    if (
      this.resetting &&
      this.targets.every((target) => target.progress === 0)
    ) {
      this.state.finishReset();
      this.resetting = false;
    }
    return startedReset;
  }
}
