import type { PlayerId } from "../core/scoring";
import type { GameSimulation } from "../simulation/game";
import { crownHeight } from "../table/crown";
import type { BallView, FlipperView, SeatView } from "./computer-player";

/** Balls higher than this above the crown are on ramps or in the air. */
const SURFACE_TOLERANCE = 0.03;

/**
 * Everything a person at `player`'s corner can see: live balls on the
 * playfield, their own flippers' current arms and whether their shooter is
 * waiting for a pull. Reads the simulation without changing it.
 */
export function seatView(game: GameSimulation, player: PlayerId): SeatView {
  const balls: BallView[] = [];
  for (const { id, body } of game.getBallBodies()) {
    if (game.rules.inventory.get(id).state !== "live") continue;
    const position = body.translation();
    if (position.y - crownHeight(position.x, position.z) > SURFACE_TOLERANCE)
      continue;
    const velocity = body.linvel();
    balls.push({
      x: position.x,
      z: position.z,
      vx: velocity.x,
      vz: velocity.z,
    });
  }
  const flippers: FlipperView[] = game.flippers
    .filter((flipper) => flipper.player === player)
    .map(({ side, physics }) => {
      // The body sits at the middle of the arm, so the tip mirrors the pivot.
      const middle = physics.body.translation();
      return {
        side,
        pivotX: physics.pivot.x,
        pivotZ: physics.pivot.z,
        tipX: 2 * middle.x - physics.pivot.x,
        tipZ: 2 * middle.z - physics.pivot.z,
      };
    });
  return {
    tick: game.rules.match.tick,
    balls,
    flippers,
    shooterReady: game.rules.shooters.acceptsCharge(player),
  };
}
