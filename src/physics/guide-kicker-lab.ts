import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { ContactCoil } from "../mechanisms/coil";
import { cornerFrame, cornerPoint } from "../table/corners";
import { hasFiniteBallMotion, isCenteredBall } from "./ball-identity";
import { searchSwitchContact } from "./contact-switch";

type Ball = { id: string; body: RAPIER.RigidBody; collider: RAPIER.Collider };

/** Experimental sensed guide actuator; not installed in normal gameplay. */
export class GuideKickerLab {
  private readonly coil: ContactCoil;
  private readonly normalWeight: number;
  private lastBallId: string | null = null;
  constructor(
    private readonly world: RAPIER.World,
    readonly player: PlayerId,
    readonly collider: RAPIER.Collider,
    options: { impulse?: number; normalWeight?: number } = {},
  ) {
    this.assertMount();
    const impulse = options.impulse ?? 0.35;
    this.normalWeight = options.normalWeight ?? 0.6;
    if (
      !Number.isFinite(this.normalWeight) ||
      this.normalWeight <= 0 ||
      this.normalWeight >= 1
    )
      throw new RangeError("Invalid guide kicker direction");
    this.coil = new ContactCoil(`guide-${player}`, 240, impulse);
  }
  private assertMount(): void {
    const { player, collider, world } = this;
    if (
      ![1, 2, 3, 4].includes(player) ||
      !collider.isValid() ||
      world.getCollider(collider.handle) !== collider ||
      !collider.isEnabled() ||
      collider.parent() !== null ||
      collider.isSensor() ||
      collider.shape.type !== RAPIER.ShapeType.Cuboid
    )
      throw new Error("Invalid guide kicker mounting collider");
    const frame = cornerFrame(player),
      side = player === 1 || player === 3 ? 1 : -1,
      position = collider.translation(),
      expected = cornerPoint(frame, 0.035, side * 0.25, 0.24),
      half = collider.halfExtents()!,
      orientation = collider.rotation();
    const along = new THREE.Vector3()
        .copy(frame.inward)
        .multiplyScalar(0.2)
        .addScaledVector(new THREE.Vector3().copy(frame.right), side * 0.5)
        .normalize(),
      up = new THREE.Vector3().copy(frame.normal),
      across = new THREE.Vector3().crossVectors(along, up),
      rotation = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(along, up, across),
      );
    if (
      ![
        position.x,
        position.y,
        position.z,
        half.x,
        half.y,
        half.z,
        orientation.x,
        orientation.y,
        orientation.z,
        orientation.w,
      ].every(Number.isFinite) ||
      Math.hypot(
        position.x - expected.x,
        position.y - expected.y,
        position.z - expected.z,
      ) > 1e-5 ||
      Math.abs(half.x - Math.hypot(0.2, 0.5) / 2) > 1e-5 ||
      Math.abs(half.y - 0.24) > 1e-5 ||
      Math.abs(half.z - 0.005) > 1e-5 ||
      Math.abs(
        Math.hypot(orientation.x, orientation.y, orientation.z, orientation.w) -
          1,
      ) > 1e-5 ||
      Math.abs(rotation.dot(new THREE.Quaternion().copy(orientation))) <
        0.999999
    )
      throw new Error("Invalid guide kicker mounting collider");
  }
  replayState() {
    return {
      player: this.player,
      normalWeight: this.normalWeight,
      coil: this.coil.replayState(),
      lastBallId: this.lastBallId,
    };
  }
  step(
    tick: number,
    balls: readonly Ball[],
  ): {
    ballId: string;
    point: { x: number; y: number; z: number };
    direction: { x: number; y: number; z: number };
    impulse: number;
  } | null {
    if (!Number.isSafeInteger(tick) || tick < 0)
      throw new RangeError("Invalid guide kicker tick");
    this.assertMount();
    if (new Set(balls.map((ball) => ball.id)).size !== balls.length)
      throw new Error("Duplicate guide kicker ball");
    if (
      balls.some(
        (ball) =>
          !isCenteredBall(this.world, ball, true) ||
          !hasFiniteBallMotion(ball.body) ||
          !ball.body.isEnabled() ||
          !ball.collider.isEnabled(),
      ) ||
      new Set(balls.map((ball) => ball.body)).size !== balls.length ||
      new Set(balls.map((ball) => ball.collider)).size !== balls.length
    )
      throw new Error("Invalid guide kicker ball set");
    const sx = this.player === 1 || this.player === 4 ? -1 : 1;
    const sz = this.player <= 2 ? -1 : 1;
    const eligible = balls.flatMap((ball) => {
      const contact = searchSwitchContact(this.world, this.collider, ball);
      if (!contact) return [];
      const point = contact.point1,
        normal = contact.normal1;
      if (
        point.x * sx < 1.15 ||
        point.x * sx > 1.21 ||
        point.z * sz < 0.19 ||
        point.z * sz > 0.27 ||
        point.y < 0.02 ||
        point.y > 0.12 ||
        normal.x * -sx < 0.5
      )
        return [];
      // The proposed pad faces out of the rail with an along-guide component.
      const length = Math.hypot(normal.x, normal.z);
      if (length < 1e-6) return [];
      const nx = normal.x / length,
        nz = normal.z / length;
      const sign = nx * -sz >= 0 ? 1 : -1;
      const tangentWeight = Math.sqrt(1 - this.normalWeight ** 2);
      const direction = {
        x: this.normalWeight * nx - tangentWeight * sign * nz,
        y: 0,
        z: this.normalWeight * nz + tangentWeight * sign * nx,
      };
      if (direction.x * nx + direction.z * nz <= 0 || direction.z * -sz <= 0)
        return [];
      return [{ ball, point, direction }];
    });
    eligible.sort((a, b) =>
      a.ball.id < b.ball.id ? -1 : a.ball.id > b.ball.id ? 1 : 0,
    );
    const selected =
      eligible.find(
        ({ ball }) => this.lastBallId !== null && ball.id > this.lastBallId,
      ) ?? eligible[0];
    if (!selected || !this.coil.fire(tick, selected.ball.body, selected))
      return null;
    this.lastBallId = selected.ball.id;
    return {
      ballId: selected.ball.id,
      point: { ...selected.point },
      direction: { ...selected.direction },
      impulse: this.coil.impulse,
    };
  }
}
