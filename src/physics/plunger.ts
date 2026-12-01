import RAPIER from "@dimforge/rapier3d-compat";
import { replayBody } from "./replay-body";
export interface Vector {
  x: number;
  y: number;
  z: number;
}
export interface PlungerParameters {
  spring: number;
  mass: number;
  damping: number;
  travel: number;
}
export const PLUNGER_DEFAULTS: Readonly<PlungerParameters> = Object.freeze({
  spring: 600,
  mass: 0.15,
  damping: 0.08,
  travel: 0.04,
});
/** Kinematic spring-driven plunger: all ball motion comes from physical contact. */
export class SpringPlunger {
  readonly body: RAPIER.RigidBody;
  private compression = 0;
  private velocity = 0;
  private released = false;
  private needsStage = false;
  private readonly axis: Vector;
  get readyToCharge(): boolean {
    return !this.released;
  }
  replayState() {
    return {
      compression: this.compression,
      velocity: this.velocity,
      released: this.released,
      needsStage: this.needsStage,
      body: replayBody(this.body),
    };
  }
  constructor(
    private readonly world: RAPIER.World,
    private readonly rest: Vector,
    axis: Vector,
    rotation: { x: number; y: number; z: number; w: number },
    readonly parameters: PlungerParameters = PLUNGER_DEFAULTS,
  ) {
    const length = Math.hypot(axis.x, axis.y, axis.z);
    if (
      !Number.isFinite(length) ||
      length === 0 ||
      !Object.values(parameters).every(Number.isFinite) ||
      parameters.spring <= 0 ||
      parameters.mass <= 0 ||
      parameters.damping < 0 ||
      parameters.travel <= 0
    )
      throw new RangeError("Invalid plunger parameters");
    this.axis = { x: axis.x / length, y: axis.y / length, z: axis.z / length };
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(rest.x, rest.y, rest.z)
        .setRotation(rotation),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.006, 0.018, 0.018).setCollisionGroups(
        0x00020001,
      ),
      this.body,
    );
  }
  charge(fraction: number): void {
    if (
      !Number.isFinite(fraction) ||
      fraction < 0 ||
      fraction > 1 ||
      this.released
    )
      throw new RangeError("Invalid plunger charge");
    this.compression = fraction * this.parameters.travel;
    this.velocity = 0;
    this.needsStage = true;
    this.body.setNextKinematicTranslation(this.position());
  }
  release(): void {
    this.released = true;
  }
  step(): boolean {
    if (this.needsStage) {
      this.needsStage = false;
      this.body.setNextKinematicTranslation(this.position());
      return true;
    }
    if (!this.released) return false;
    const dt = this.world.timestep,
      p = this.parameters;
    this.velocity +=
      ((-p.spring * this.compression - p.damping * this.velocity) / p.mass) *
      dt;
    this.compression += this.velocity * dt;
    if (this.compression <= 0) {
      this.compression = 0;
      this.velocity = 0;
      this.released = false;
    }
    this.body.setNextKinematicTranslation(this.position());
    return true;
  }
  private position(): Vector {
    return {
      x: this.rest.x - this.axis.x * this.compression,
      y: this.rest.y - this.axis.y * this.compression,
      z: this.rest.z - this.axis.z * this.compression,
    };
  }
}
