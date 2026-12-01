import type RAPIER from "@dimforge/rapier3d-compat";
import type { GameSimulation } from "../simulation/game";

/**
 * Fixed cuboid hardware that the game view draws as one instanced rail mesh.
 * Collider-free side kickers sense balls by proximity and have no body to
 * draw, so they are skipped. Every returned collider is a cuboid: the
 * renderer scales a unit box by its half extents.
 */
export function staticRailColliders(game: GameSimulation): RAPIER.Collider[] {
  const colliders = [
    ...game.kickers.flatMap((kicker) =>
      kicker.collider ? [kicker.collider] : [],
    ),
    ...game.lanes.flatMap((lane) =>
      lane.colliders.filter(
        (collider) =>
          (!lane.floorMesh ||
            collider.handle !== lane.floorColliders[0].handle) &&
          collider.handle !== lane.roof?.handle,
      ),
    ),
    ...game.feeds.flatMap((feed) => feed.fixed),
    // The split feeder wall is already included above.
    ...game.serviceTrays.flatMap((tray) => tray.fixed.slice(1)),
    ...game.serviceChutes.flatMap((chute) =>
      [...chute.passage.tunnel, ...chute.fixed].filter(
        (collider, index, all) =>
          all.findIndex((other) => other.handle === collider.handle) === index,
      ),
    ),
    ...game.serviceOverflows.flatMap((pocket) =>
      pocket.fixed.filter((collider) => collider.handle !== pocket.roof.handle),
    ),
  ];
  for (const collider of colliders)
    if (!collider.halfExtents())
      throw new Error(
        `Static rail collider ${collider.handle} is not a cuboid and cannot be drawn as a rail`,
      );
  return colliders;
}
