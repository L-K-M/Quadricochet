import type RAPIER from "@dimforge/rapier3d-compat";

/** Observable rigid-body state; it does not include Rapier's solver caches. */
export function replayBody(body: RAPIER.RigidBody) {
  const vector = (value: { x: number; y: number; z: number }) => ({
    x: value.x,
    y: value.y,
    z: value.z,
  });
  const rotation = (value: { x: number; y: number; z: number; w: number }) => ({
    x: value.x,
    y: value.y,
    z: value.z,
    w: value.w,
  });
  return {
    position: vector(body.translation()),
    rotation: rotation(body.rotation()),
    nextPosition: vector(body.nextTranslation()),
    nextRotation: rotation(body.nextRotation()),
    velocity: vector(body.linvel()),
    angularVelocity: vector(body.angvel()),
    userForce: vector(body.userForce()),
    userTorque: vector(body.userTorque()),
    sleeping: body.isSleeping(),
    enabled: body.isEnabled(),
  };
}
