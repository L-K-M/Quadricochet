import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import {
  BallSleep,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";
import { drainCrossing } from "../src/physics/drains";
beforeAll(async () => {
  await RAPIER.init();
});
// Routing-experiment target, not a passing gate. The release point lies in
// the closed trench between a shooter lane's outer rail and the cabinet
// wall, which joins the side bay behind the throat plug. Neither has an
// exit for a rolling ball. This fixture used to pass only because a ghost
// contact on a crown triangle edge threw the ball about 0.35 m into the
// air. With the crown's internal-edge correction on, the ball rolls back
// and forth in the trench. A ball can only reach the trench by clearing a
// roofed shooter lane about 0.12 m tall; in 24 one-minute four-computer
// matches no live ball rose more than 52 mm above the crown. The trench
// still needs a canonical outlane or a physical seal.
it("does not trap a ball released on the accessible shooter side of each guide", () => {
  const game = new GameSimulation();
  try {
    const balls = ([1, 2, 3, 4] as const).map((player) => {
      const frame = cornerFrame(player),
        p = cornerPoint(frame, 0.12, game.lanes[player - 1].side * 0.32);
      p.y = crownHeight(p.x, p.z) + 0.014;
      return {
        player,
        ...spawnSteelBall(game.world, p, BallSleep.Never),
        crossed: false,
        escaped: false,
        path: 0,
      };
    });
    for (let step = 0; step < 9600; step++) {
      const previous = balls.map((b) => b.body.translation());
      game.world.step();
      for (const kicker of game.kickers)
        kicker.step(
          game.world,
          Math.floor(step / game.microsteps),
          balls.map((ball) => ({
            id: `fixture-${ball.player}`,
            body: ball.body,
            collider: ball.collider,
          })),
        );
      for (let i = 0; i < balls.length; i++) {
        const p = balls[i].body.translation(),
          old = previous[i];
        balls[i].crossed ||= ([1, 2, 3, 4] as const).some(
          (seat) => drainCrossing(old, p, seat) !== null,
        );
        const frame = cornerFrame(balls[i].player),
          d = {
            x: p.x - frame.origin.x,
            y: p.y - frame.origin.y,
            z: p.z - frame.origin.z,
          };
        // Moving back and forth within the sealed pocket is not an escape.
        balls[i].escaped ||=
          d.x * frame.inward.x + d.y * frame.inward.y + d.z * frame.inward.z >
          0.3;
        if (step >= 4800)
          balls[i].path += Math.hypot(p.x - old.x, p.y - old.y, p.z - old.z);
      }
    }
    for (const b of balls) {
      if (process.env.GUIDE_TRACE) {
        const contacts: object[] = [];
        game.world.contactPairsWith(b.collider, (collider) =>
          game.world.contactPair(b.collider, collider, (manifold) => {
            if (manifold.numSolverContacts())
              contacts.push({
                position: collider.translation(),
                barrier: game.barriers.findIndex(
                  (c) => c.handle === collider.handle,
                ),
                lane: game.lanes[b.player - 1].colliders.findIndex(
                  (c) => c.handle === collider.handle,
                ),
                feed: game.feeds[b.player - 1].fixed.findIndex(
                  (c) => c.handle === collider.handle,
                ),
              });
          }),
        );
        process.stderr.write(
          JSON.stringify({
            player: b.player,
            crossed: b.crossed,
            path: b.path,
            position: b.body.translation(),
            velocity: b.body.linvel(),
            contacts,
          }) + "\n",
        );
      }
      expect(b.crossed || b.path >= 0.02).toBe(true);
      expect(b.crossed || b.escaped).toBe(true);
    }
  } finally {
    game.dispose();
  }
});
