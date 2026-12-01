import type RAPIER from "@dimforge/rapier3d-compat";

/**
 * Experimental landing evidence: actual crown/ball geometry plus an outward
 * normal velocity change. Another simultaneous contact could contribute to
 * that response, so this is not a complete contact attribution proof.
 */
export function crownLandingResponse(
  crown: RAPIER.Collider,
  ball: RAPIER.Collider,
  before: { x: number; y: number; z: number },
  after: { x: number; y: number; z: number },
): boolean {
  const contact = crown.contactCollider(ball, 0.0001);
  if (!contact || contact.distance > 0.0001 || contact.normal1.y < 0.5)
    return false;
  const delta = {
    x: after.x - before.x,
    y: after.y - before.y,
    z: after.z - before.z,
  };
  return (
    delta.x * contact.normal1.x +
      delta.y * contact.normal1.y +
      delta.z * contact.normal1.z >
    0.003
  );
}
