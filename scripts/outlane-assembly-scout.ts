/** Enumerate intersections of the opt-in outlane with the assembled game. */
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { physicalOverlap } from "../tests/helpers/physical-overlap";
await RAPIER.init();
const game = new GameSimulation(null, 4, 144, 0, 4, false, false, false, true);
try {
  const labels = new Map<number, string>();
  labels.set(game.crownCollider.handle, "crown");
  game.sumps.forEach((c, i) => labels.set(c.handle, `sump-${i}`));
  game.outlaneColliders.forEach((c, i) => labels.set(c.handle, `outlane-${i}`));
  game.barriers.forEach((c, i) => labels.set(c.handle, `barrier-${i}`));
  game.cornerFillers.forEach((part, i) =>
    labels.set(part.collider.handle, `filler-${i}`),
  );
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
  for (const [i, part] of game.outlaneColliders.entries()) {
    const hits: object[] = [];
    game.world.forEachCollider((other) => {
      if (other.handle === part.handle || other.parent()?.isDynamic()) return;
      if (physicalOverlap(part, other))
        hits.push({
          name: labels.get(other.handle) ?? `unlabelled-${other.handle}`,
          shape: other.shape.type,
          at: other.translation(),
        });
    });
    console.log(JSON.stringify({ part: i, hits }));
  }
} finally {
  game.dispose();
}
