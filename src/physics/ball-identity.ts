import RAPIER from "@dimforge/rapier3d-compat";

/** Admission must not turn NaN comparisons into valid staging checks. */
export function hasFiniteBallMotion(body: RAPIER.RigidBody): boolean {
  const p = body.translation(),
    v = body.linvel(),
    w = body.angvel(),
    q = body.rotation();
  return [
    p.x,
    p.y,
    p.z,
    v.x,
    v.y,
    v.z,
    w.x,
    w.y,
    w.z,
    q.x,
    q.y,
    q.z,
    q.w,
  ].every(Number.isFinite);
}

/** The actuator guards use body centers, so only centered single-sphere balls qualify. */
export function isCenteredBall(
  world: RAPIER.World,
  ball: { id: string; body: RAPIER.RigidBody; collider: RAPIER.Collider },
  dynamic: boolean,
): boolean {
  if (
    !ball.id ||
    !ball.body.isValid() ||
    !ball.collider.isValid() ||
    world.getRigidBody(ball.body.handle) !== ball.body ||
    world.getCollider(ball.collider.handle) !== ball.collider ||
    ball.collider.parent() !== ball.body ||
    ball.body.numColliders() !== 1 ||
    (dynamic && !ball.body.isDynamic()) ||
    ball.collider.isSensor() ||
    ball.collider.shape.type !== RAPIER.ShapeType.Ball ||
    !Number.isFinite(ball.collider.radius()) ||
    Math.abs(ball.collider.radius() - 0.0135) > 1e-6
  )
    return false;
  const offset = ball.collider.translationWrtParent();
  return !!offset && Math.hypot(offset.x, offset.y, offset.z) < 1e-7;
}

/** Pending kinematic moves matter even before the next physics step. */
export function noPendingTranslation(body: RAPIER.RigidBody): boolean {
  const p = body.translation(),
    next = body.nextTranslation();
  return Math.hypot(p.x - next.x, p.y - next.y, p.z - next.z) < 1e-7;
}
