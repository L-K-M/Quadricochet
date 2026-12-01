import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { ContactCoil } from "../mechanisms/coil";
import { cornerFrame, cornerPoint } from "../table/corners";

type Ball = { id: string; body: RAPIER.RigidBody; collider: RAPIER.Collider };

/**
 * Visible sensed kicker for the shooter-side guide pocket. The pocket sits
 * between the shooter lane's outer rail and the cabinet wall; a ball that
 * settles there is held against the rail by the corner guide. The pad is a
 * proximity-sensed coil region: it drives a settled ball along the pocket
 * toward the lane's feed opening instead of letting it rest in the wedge.
 *
 * The pad intentionally adds no collider. A physical plate would block the
 * shared pocket, and even a sensor collider perturbs the solver island graph
 * that other routing fixtures depend on.
 */
export class PocketKicker {
  private readonly coil: ContactCoil;
  private readonly direction: { x: number; y: number; z: number };
  private readonly maxSpeed: number;
  private readonly radius: number;
  readonly position: { x: number; y: number; z: number };
  readonly rotation: { x: number; y: number; z: number; w: number };
  private lastBallId: string | null = null;

  constructor(
    world: RAPIER.World,
    readonly player: PlayerId,
    options: { impulse?: number; maxSpeed?: number; radius?: number } = {},
  ) {
    void world;
    const impulse = options.impulse ?? 0.7;
    if (!Number.isFinite(impulse) || impulse <= 0)
      throw new RangeError("Invalid pocket kicker impulse");
    this.maxSpeed = options.maxSpeed ?? 0.05;
    this.radius = options.radius ?? 0.02;
    if (
      !Number.isFinite(this.radius) ||
      this.radius <= 0 ||
      !Number.isFinite(this.maxSpeed) ||
      this.maxSpeed < 0
    )
      throw new RangeError("Invalid pocket kicker gate");
    const frame = cornerFrame(player);
    const side = player === 1 || player === 3 ? 1 : -1;
    // The sensed region sits just outside a settled ball's resting line,
    // between the corner guide and the cabinet wall.
    this.position = cornerPoint(frame, 0.079, side * 0.326, 0.012);
    const x = new THREE.Vector3(frame.inward.x, frame.inward.y, frame.inward.z);
    const y = new THREE.Vector3(frame.normal.x, frame.normal.y, frame.normal.z);
    const z = new THREE.Vector3().crossVectors(x, y);
    const q = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    this.rotation = { x: q.x, y: q.y, z: q.z, w: q.w };
    this.coil = new ContactCoil(`pocket-${player}`, 240, impulse);
    // Mostly inward, with a component along the pocket toward the feed opening.
    const direction = new THREE.Vector3(frame.inward.x, 0, frame.inward.z)
      .addScaledVector(
        new THREE.Vector3(frame.right.x, 0, frame.right.z),
        -0.6 * side,
      )
      .normalize();
    this.direction = { x: direction.x, y: direction.y, z: direction.z };
  }

  replayState() {
    return {
      player: this.player,
      coil: this.coil.replayState(),
      lastBallId: this.lastBallId,
    };
  }

  step(world: RAPIER.World, tick: number, balls: readonly Ball[]): void {
    const contacts: {
      id: string;
      body: RAPIER.RigidBody;
      point: { x: number; y: number; z: number };
    }[] = [];
    for (const ball of balls) {
      const velocity = ball.body.linvel();
      const p = ball.body.translation();
      const distance = Math.hypot(
        p.x - this.position.x,
        p.y - this.position.y,
        p.z - this.position.z,
      );
      if (
        distance <= this.radius &&
        Math.hypot(velocity.x, velocity.y, velocity.z) <= this.maxSpeed
      )
        contacts.push({
          id: ball.id,
          body: ball.body,
          point: { x: p.x, y: p.y, z: p.z },
        });
    }
    contacts.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const next =
      contacts.find(
        (contact) => this.lastBallId !== null && contact.id > this.lastBallId,
      ) ?? contacts[0];
    if (
      next &&
      this.coil.fire(tick, next.body, {
        direction: this.direction,
        point: next.point,
      })
    )
      this.lastBallId = next.id;
  }
}
