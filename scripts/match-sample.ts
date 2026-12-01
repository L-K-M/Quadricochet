import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
await RAPIER.init();
const game = new GameSimulation(null, 4, 144);
try {
  game.start();
  for (let i = 0; i < 43200; i++) game.step();
  console.log(
    JSON.stringify({
      tick: game.rules.match.tick,
      phase: game.rules.match.phase,
      launches: game.launchCount,
      scores: [1, 2, 3, 4].map((p) =>
        game.rules.ledger.score(p as 1 | 2 | 3 | 4),
      ),
      balls: game.getBallBodies().map((b) => ({
        id: b.id,
        position: b.body.translation(),
        velocity: b.body.linvel(),
      })),
      occupants: [1, 2, 3, 4].map((p) =>
        game.rules.shooters.occupant(p as 1 | 2 | 3 | 4),
      ),
      states: [1, 2, 3, 4].map(
        (i) => game.rules.inventory.get(`base-${i}`).state,
      ),
    }),
  );
} finally {
  game.dispose();
}
