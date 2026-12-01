import type RAPIER from "@dimforge/rapier3d-compat";

/** Static box rendering requires a live, solid collider with cuboid dimensions. */
export function isRenderableCuboid(
  collider: RAPIER.Collider | null | undefined,
): collider is RAPIER.Collider {
  return Boolean(
    collider?.isValid() &&
    !collider.isSensor() &&
    collider.halfExtents() !== null,
  );
}

export function renderableCuboids(
  colliders: readonly (RAPIER.Collider | null | undefined)[],
): RAPIER.Collider[] {
  return colliders.filter(isRenderableCuboid);
}
