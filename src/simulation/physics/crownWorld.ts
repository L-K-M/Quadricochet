import RAPIER from "@dimforge/rapier3d-compat";
import { bakeCrown } from "../../table/bakeCrown";
import { frozenDrainMesh } from "../../table/frozen-drain";

/** Gravity magnitude in m/s²; the world applies it along -y. */
export const GRAVITY = 9.81;
/** Regulation pinball diameter is 27 mm. */
export const BALL_DIAMETER = 0.027;
export const BALL_RADIUS = BALL_DIAMETER / 2;
/** Unvalidated starting mass from plan §5.1. */
export const BALL_MASS = 0.08;
/** Standalone laboratory timestep. The playable simulation selects its own rate. */
export const LAB_MICROSTEP_SECONDS = 1 / 480;
/**
 * Starting material tuning inside plan §5.1 ranges (restitution 0.15–0.30,
 * friction 0.05–0.20). These are inputs to fixtures, not final calibration.
 */
export const PLAYFIELD_RESTITUTION = 0.2;
export const PLAYFIELD_FRICTION = 0.15;

export interface Vector3Like {
  x: number;
  y: number;
  z: number;
}

export interface CrownWorld {
  readonly world: RAPIER.World;
  readonly collider: RAPIER.Collider;
  stepMicrosteps(count: number): void;
  dispose(): void;
}

/**
 * Build the fixed analytic crown as a real Rapier trimesh.
 *
 * Callers must have awaited `RAPIER.init()`. The crown is a single continuous
 * static surface: there is no flat floor and no scripted radial impulse.
 */
export function createCrownWorld(
  drains = false,
  candidate?: { positions: Float32Array; indices: Uint32Array },
): CrownWorld {
  if (candidate && !drains)
    throw new Error("A candidate drain mesh requires the drain world");
  const baked = candidate ?? (drains ? frozenDrainMesh() : bakeCrown());
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = LAB_MICROSTEP_SECONDS;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const collider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(
      baked.positions,
      baked.indices,
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
    )
      .setRestitution(PLAYFIELD_RESTITUTION)
      .setFriction(PLAYFIELD_FRICTION)
      .setCollisionGroups(0x00040001),
    body,
  );
  return {
    world,
    collider,
    stepMicrosteps(count: number): void {
      if (!Number.isSafeInteger(count) || count < 0) {
        throw new RangeError("Microstep count must be a non-negative integer");
      }
      for (let i = 0; i < count; i++) world.step();
    },
    dispose(): void {
      world.free();
    },
  };
}

/** Whether the physics engine may put a resting ball to sleep. */
export enum BallSleep {
  /** Engine default; standalone laboratories that test waking rely on it. */
  Allowed = "allowed",
  /**
   * Never sleep. The engine sleeps a body that stays slow for about a
   * second, which freezes a ball that is turning back on a gentle slope.
   */
  Never = "never",
}

export interface SteelBall {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
}

/** Spawn a dynamic steel ball with continuous collision detection enabled. */
export function spawnSteelBall(
  world: RAPIER.World,
  position: Vector3Like,
  sleep = BallSleep.Allowed,
): SteelBall {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(position.x, position.y, position.z)
      .setCcdEnabled(true)
      .setLinearDamping(0)
      .setAngularDamping(0)
      .setCanSleep(sleep === BallSleep.Allowed),
  );
  const collider = world.createCollider(
    RAPIER.ColliderDesc.ball(BALL_RADIUS)
      .setMass(BALL_MASS)
      .setRestitution(PLAYFIELD_RESTITUTION)
      .setFriction(PLAYFIELD_FRICTION),
    body,
  );
  return { body, collider };
}

/**
 * Mechanical energy `½m|v|² + ½ωᵀIω + mgy`, using the y=0 plane as the
 * potential datum. The ball is a uniform sphere, so its principal inertia is
 * isotropic and world-frame angular velocity can be used directly.
 */
export function mechanicalEnergy(body: RAPIER.RigidBody): number {
  const velocity = body.linvel();
  const angularVelocity = body.angvel();
  const inertia = body.principalInertia();
  return (
    0.5 * body.mass() * (velocity.x ** 2 + velocity.y ** 2 + velocity.z ** 2) +
    0.5 *
      (inertia.x * angularVelocity.x ** 2 +
        inertia.y * angularVelocity.y ** 2 +
        inertia.z * angularVelocity.z ** 2) +
    body.mass() * GRAVITY * body.translation().y
  );
}
