import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame, cornerPoint } from "../src/table/corners";

// Static floor and guide probe for one traffic-compatible sphere position.
// This is not a route, a tray, or a moving-envelope acceptance check.
await RAPIER.init();
const game = new GameSimulation(null, 4, 144, 0, 4, true);
try {
  const results: object[] = [];
  const u = Number(process.env.OVERFLOW_U ?? 0.22);
  const s = Number(process.env.OVERFLOW_S ?? 0.44);
  const h = Number(process.env.OVERFLOW_H ?? 0.0235);
  const backOffset = Number(process.env.OVERFLOW_BACK_OFFSET ?? 0.025);
  if (![u, s, h, backOffset].every(Number.isFinite) || backOffset < 0.018)
    throw new RangeError("Invalid overflow position");
  const names = new Map<number, string>();
  for (const [index, lane] of game.lanes.entries())
    for (const [part, collider] of lane.colliders.entries())
      names.set(collider.handle, `lane-${index + 1}-${part}`);
  for (const [index, feed] of game.feeds.entries())
    for (const [part, collider] of feed.fixed.entries())
      names.set(collider.handle, `feed-${index + 1}-${part}`);
  for (const [index, tray] of game.serviceTrays.entries())
    for (const [part, collider] of tray.fixed.entries())
      names.set(collider.handle, `service-${index + 1}-${part}`);
  for (const [index, collider] of game.barriers.entries())
    names.set(collider.handle, `barrier-${index}`);
  for (const seat of [1, 2, 3, 4] as const) {
    const frame = cornerFrame(seat);
    const x = new THREE.Vector3(frame.inward.x, frame.inward.y, frame.inward.z);
    const y = new THREE.Vector3(frame.normal.x, frame.normal.y, frame.normal.z);
    const z = new THREE.Vector3().crossVectors(x, y);
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    const side = seat === 1 || seat === 3 ? 1 : -1;
    const parts = [
      {
        name: "floor",
        u,
        s,
        h: h - 0.0185,
        half: [0.022, 0.005, 0.022],
      },
      {
        name: "outer",
        u,
        s: s + 0.025,
        h: h + 0.0115,
        half: [0.022, 0.025, 0.003],
      },
      {
        name: "inner",
        u,
        s: s - 0.025,
        h: h + 0.0115,
        half: [0.022, 0.025, 0.003],
      },
      {
        name: "back",
        u: u - backOffset,
        s,
        h: h + 0.0115,
        half: [0.003, 0.025, 0.022],
      },
    ] as const;
    for (const part of parts) {
      const p = cornerPoint(frame, part.u, side * part.s, part.h);
      const shape = new RAPIER.Cuboid(part.half[0], part.half[1], part.half[2]);
      const hits: object[] = [];
      game.world.forEachCollider((collider) => {
        if (collider.isSensor()) return;
        const contact = collider.contactShape(shape, p, rotation, 0);
        if (contact && contact.distance < -0.0001)
          hits.push({
            name: names.get(collider.handle) ?? "other",
            depth: contact.distance,
            at: collider.translation(),
            shape: collider.shape.type,
          });
      });
      results.push({ seat, part: part.name, hits });
    }
  }
  process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
} finally {
  game.dispose();
}
