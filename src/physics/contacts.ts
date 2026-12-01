import RAPIER from "@dimforge/rapier3d-compat";
import type { PlayerId } from "../core/scoring";
export interface FlipperColliderGroup {
  readonly player: PlayerId;
  readonly id: string;
  readonly colliders: readonly RAPIER.Collider[];
}
export interface BallCollider {
  readonly id: string;
  readonly collider: RAPIER.Collider;
}
export interface FlipperImpulse {
  readonly player: PlayerId;
  readonly flipperId: string;
  readonly ballId: string;
  readonly impulse: number;
  readonly normals: readonly { x: number; y: number; z: number }[];
}
/** Collect solver impulses by physical flipper and ball; never mutate the world inside callbacks. */
export function collectFlipperImpulses(
  world: RAPIER.World,
  flippers: readonly FlipperColliderGroup[],
  balls: readonly BallCollider[],
): FlipperImpulse[] {
  const events: FlipperImpulse[] = [];
  for (const flipper of flippers)
    for (const ball of balls) {
      let impulse = 0;
      const normals: { x: number; y: number; z: number }[] = [];
      for (const collider of flipper.colliders)
        world.contactPair(collider, ball.collider, (manifold, flipped) => {
          let manifoldImpulse = 0;
          for (let i = 0; i < manifold.numContacts(); i++) {
            const value = manifold.contactImpulse(i);
            if (!Number.isFinite(value))
              throw new Error("Invalid contact impulse");
            manifoldImpulse += Math.max(0, value);
          }
          if (manifoldImpulse > 0) {
            const normal = manifold.normal(),
              sign = flipped ? -1 : 1;
            if (![normal.x, normal.y, normal.z].every(Number.isFinite))
              throw new Error("Invalid contact normal");
            normals.push({
              x: normal.x * sign,
              y: normal.y * sign,
              z: normal.z * sign,
            });
            impulse += manifoldImpulse;
          }
        });
      if (impulse > 0)
        events.push({
          player: flipper.player,
          flipperId: flipper.id,
          ballId: ball.id,
          impulse,
          normals,
        });
    }
  const compare = (a: string, b: string): number =>
    a < b ? -1 : a > b ? 1 : 0;
  return events.sort(
    (a, b) => compare(a.flipperId, b.flipperId) || compare(a.ballId, b.ballId),
  );
}
