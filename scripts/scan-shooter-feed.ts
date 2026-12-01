import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame, cornerPoint } from "../src/table/corners";

// Static ball-envelope scout, excluding this lane's own feed and floor. A
// clear result does not validate those parts, actuator sweeps, or traffic.
await RAPIER.init();
const game = new GameSimulation(null, 4, 144);
try {
  const sphere = new RAPIER.Ball(0.0135);
  const orientation = { x: 0, y: 0, z: 0, w: 1 };
  const rows = [];
  for (let n = 0; n <= 9; n++) {
    const u = 0.15 + n * 0.02;
    const perSeat = [];
    for (const seat of [1, 2, 3, 4] as const) {
      const frame = cornerFrame(seat),
        lane = game.lanes[seat - 1],
        feed = game.feeds[seat - 1];
      const ignored = new Set([
        ...lane.floorColliders.map((collider) => collider.handle),
        ...lane.outerRailSegments.map((collider) => collider.handle),
        ...feed.fixed.map((collider) => collider.handle),
        feed.gate.collider.handle,
        feed.pusher.collider.handle,
      ]);
      const obstacles = new Map<number, { x: number; y: number; z: number }>();
      for (let sample = 0; sample <= 16; sample++) {
        const s = lane.side * (0.26 + sample * 0.01);
        const point = cornerPoint(frame, u, s, 0.0235);
        game.world.forEachCollider((collider) => {
          if (
            ignored.has(collider.handle) ||
            collider.isSensor() ||
            collider.parent()?.isDynamic()
          )
            return;
          const contact = collider.contactShape(sphere, point, orientation, 0);
          if (contact && contact.distance < -0.0003)
            obstacles.set(collider.handle, collider.translation());
        });
      }
      perSeat.push({ seat, obstacles: [...obstacles.values()] });
    }
    rows.push({ u, perSeat });
  }
  process.stdout.write(JSON.stringify(rows, null, 2) + "\n");
} finally {
  game.dispose();
}
