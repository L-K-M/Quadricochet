import RAPIER from "@dimforge/rapier3d-compat";

/** Snapshot the existing physical spheres so mechanism sweeps include them. */
export function existingGameBalls(world: RAPIER.World): {
  id: string;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}[] {
  const balls = new Map<
    number,
    { id: string; body: RAPIER.RigidBody; collider: RAPIER.Collider }
  >();
  world.forEachCollider((collider) => {
    const body = collider.parent();
    if (collider.shape.type === RAPIER.ShapeType.Ball && body?.isDynamic())
      balls.set(body.handle, { id: `existing-${body.handle}`, body, collider });
  });
  return [...balls.values()];
}
