/** Trace the real colliders encountered by a midpoint ball; no changes to the table. */
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
await RAPIER.init();
const microsteps = 4;
const game = new GameSimulation(null, 4, 144, 0, microsteps);
try {
  if (process.env.MIDPOINT_OPEN_FEED)
    for (const feed of game.feeds)
      game.world.removeCollider(feed.fixed[1], true);
  for (const ball of game.getBallBodies())
    game.world.removeRigidBody(ball.body);
  const ball = {
    id: "scout",
    ...spawnSteelBall(game.world, { x: -1.1745257, y: 0.0583, z: -0.0631455 }),
  };
  const labels = new Map<number, string>();
  game.barriers.forEach((c, i) => labels.set(c.handle, `barrier-${i}`));
  game.kickers.forEach((c, i) => {
    if (c.collider) labels.set(c.collider.handle, `kicker-${i}`);
  });
  game.lanes.forEach((lane, i) =>
    lane.colliders.forEach((c, j) => labels.set(c.handle, `lane-${i}-${j}`)),
  );
  game.feeds.forEach((feed, i) => {
    feed.fixed.forEach((c, j) => labels.set(c.handle, `feed-${i}-${j}`));
    labels.set(feed.gate.collider.handle, `feed-${i}-gate`);
    labels.set(feed.pusher.collider.handle, `feed-${i}-pusher`);
  });
  labels.set(game.crownCollider.handle, "crown");
  let lastImpact = -999;
  for (let step = 0; step < 960 * 8; step++) {
    game.world.step();
    const before = game.kickers.map((k) => k.replayState().coil.nextTick);
    game.kickers.forEach((k) =>
      k.step(game.world, Math.floor(step / microsteps), [ball]),
    );
    if (
      game.kickers.some((k, i) => k.replayState().coil.nextTick !== before[i])
    )
      console.log(
        JSON.stringify({
          step,
          kind: "kick",
          p: ball.body.translation(),
          v: ball.body.linvel(),
        }),
      );
    let largest = 0,
      hit = "",
      at: unknown;
    game.world.contactPairsWith(ball.collider, (other) =>
      game.world.contactPair(ball.collider, other, (m) => {
        let impulse = 0;
        for (let i = 0; i < m.numContacts(); i++)
          impulse += Math.max(0, m.contactImpulse(i));
        if (impulse > largest) {
          largest = impulse;
          hit = labels.get(other.handle) ?? `other-${other.handle}`;
          at = other.translation();
        }
      }),
    );
    if (largest > 0.01 && step - lastImpact > 10) {
      lastImpact = step;
      console.log(
        JSON.stringify({
          step,
          kind: "impact",
          hit,
          at,
          impulse: largest,
          p: ball.body.translation(),
          v: ball.body.linvel(),
        }),
      );
    }
    if (step % 480 === 0)
      console.log(
        JSON.stringify({
          step,
          kind: "sample",
          p: ball.body.translation(),
          v: ball.body.linvel(),
        }),
      );
  }
} finally {
  game.dispose();
}
