import RAPIER from "@dimforge/rapier3d-compat";
import { PlanarFrame } from "./planar-frame";

/**
 * Isolated flat-fixture brake experiment. The caller must provide a floor and
 * ball. There are no end stops, admission guards or fork integration here.
 */
export function buildForkBrakeLab(world: RAPIER.World) {
  return ([-1, 1] as const).map((side) => {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, 0.016, side * 0.0156)
        .enabledTranslations(false, false, true)
        .lockRotations()
        .setGravityScale(0)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.03, 0.012, 0.002)
        .setMass(0.02)
        .setFriction(0.15),
      body,
    );
    // Force acts on the physical pad, never directly on the ball.
    body.addForce({ x: 0, y: 0, z: -side * 0.7 }, true);
    return { body, collider };
  });
}

/** Separate joint-driven experiment; callers still need traffic interlocks. */
export function buildJointBrakeLab(
  world: RAPIER.World,
  frame = new PlanarFrame(),
) {
  return ([-1, 1] as const).map((side) => {
    const anchorPosition = frame.toWorld({ x: 0, y: 0.016, z: side * 0.0176 }),
      padPosition = frame.toWorld({ x: 0, y: 0.016, z: side * 0.0156 }),
      rotation = frame.rotationToWorld({ x: 0, y: 0, z: 0, w: 1 });
    const anchor = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(anchorPosition.x, anchorPosition.y, anchorPosition.z)
        .setRotation(rotation),
    );
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(padPosition.x, padPosition.y, padPosition.z)
        .setRotation(rotation)
        .setGravityScale(0)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.03, 0.012, 0.002)
        .setMass(0.02)
        .setFriction(0.15),
      body,
    );
    const joint = world.createImpulseJoint(
      RAPIER.JointData.prismatic(
        { x: 0, y: 0, z: -side * 0.002 },
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 1 },
      ),
      anchor,
      body,
      true,
    );
    if (!(joint instanceof RAPIER.PrismaticImpulseJoint))
      throw new Error("Expected a prismatic brake joint");
    joint.setLimits(-0.003, 0.003);
    joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
    joint.configureMotorPosition(-side * 0.002, 5000, 10);
    joint.setMotorMaxForce(0.7);
    return { anchor, body, collider, joint };
  });
}
