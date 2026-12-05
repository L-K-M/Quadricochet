import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { cornerFrame, cornerPoint } from "../table/corners";
import { crownHeight } from "../table/crown";
import { Spinner } from "../mechanisms/spinner";
import { replayBody } from "./replay-body";
import { portableAtan2 } from "../core/portable-math";
/**
 * Rotor blade half-extents, metres: along the axle, along the playfield
 * normal when hanging, and through the blade. The blade hangs from the axle
 * by its top edge, so its centre sits one half height below the axle.
 */
export const SPINNER_BLADE_HALF = {
  width: 0.025,
  height: 0.012,
  thickness: 0.003,
};
/**
 * Axle height above the crown. A 27 mm ball must pass under the blade when
 * it swings flat, so the axle sits above the ball's top by the blade's half
 * thickness plus 4 mm of slack for the crown's curvature. The hanging blade
 * still reaches below the ball's centre, so a rolling ball strikes its face.
 */
export const SPINNER_AXLE_HEIGHT = 0.034;
/** Physical revolute rotor; ball contacts supply all rotational energy. */
export class SpinnerRotor {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly logic: Spinner;
  private readonly base: THREE.Quaternion;
  private lastAngle = 0;
  constructor(
    private readonly world: RAPIER.World,
    readonly player: PlayerId,
  ) {
    this.logic = new Spinner(Math.round(0.5 / world.timestep));
    const frame = cornerFrame(player),
      side = player === 1 || player === 3 ? -1 : 1,
      p = cornerPoint(frame, 0.5, side * 0.17);
    const x = new THREE.Vector3(frame.right.x, frame.right.y, frame.right.z),
      y = new THREE.Vector3(frame.normal.x, frame.normal.y, frame.normal.z),
      z = new THREE.Vector3().crossVectors(x, y);
    this.base = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    const position = {
      x: p.x,
      y: crownHeight(p.x, p.z) + SPINNER_AXLE_HEIGHT,
      z: p.z,
    };
    const mount = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(position.x, position.y, position.z)
        .setRotation(this.base),
    );
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setRotation(this.base)
        .setAngularDamping(0.12),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(
        SPINNER_BLADE_HALF.width,
        SPINNER_BLADE_HALF.height,
        SPINNER_BLADE_HALF.thickness,
      )
        .setTranslation(0, -SPINNER_BLADE_HALF.height, 0)
        .setMass(0.02)
        .setCollisionGroups(0x00020001),
      this.body,
    );
    world.createImpulseJoint(
      RAPIER.JointData.revolute(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
      ),
      mount,
      this.body,
      true,
    );
  }
  contacts(
    world: RAPIER.World,
    balls: readonly { id: string; collider: RAPIER.Collider }[],
  ): { ballId: string; impulse: number }[] {
    const result: { ballId: string; impulse: number }[] = [];
    for (const ball of balls)
      world.contactPair(this.collider, ball.collider, (manifold) => {
        let impulse = 0;
        for (let i = 0; i < manifold.numContacts(); i++)
          impulse += Math.max(0, manifold.contactImpulse(i));
        if (impulse > 0) result.push({ ballId: ball.id, impulse });
      });
    return result;
  }
  replayState() {
    return {
      player: this.player,
      lastAngle: this.lastAngle,
      logic: this.logic.replayState(),
      body: replayBody(this.body),
    };
  }
  /** Sample after each physics microstep; unwrap the angle and use physical angular velocity. */
  sample(): { turns: number; driver: PlayerId | null; toggle: boolean } {
    const q = this.body.rotation(),
      relative = this.base
        .clone()
        .invert()
        .multiply(new THREE.Quaternion(q.x, q.y, q.z, q.w));
    // The angle is replay state, so it must round alike in every runtime.
    const angle = 2 * portableAtan2(relative.x, relative.w);
    let delta = angle - this.lastAngle;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    this.lastAngle = angle;
    const w = this.body.angvel();
    if (Math.hypot(w.x, w.y, w.z) * this.world.timestep >= Math.PI)
      throw new Error("Spinner motion exceeds unambiguous sampling rate");
    return this.logic.step(delta, Math.hypot(w.x, w.y, w.z));
  }
}
