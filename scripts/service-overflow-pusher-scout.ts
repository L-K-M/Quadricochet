import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame, cornerPoint } from "../src/table/corners";

// Sampled empty-stroke packaging probe. This does not create a drive, check
// continuous sweeps, or demonstrate ball transfer.
await RAPIER.init();
const game = new GameSimulation(null, 4, 144, 0, 4, true);
try {
  const u = Number(process.env.OVERFLOW_U ?? 0.24);
  const s = Number(process.env.OVERFLOW_S ?? 0.43);
  const h = Number(process.env.OVERFLOW_H ?? 0.0735);
  if (![u, s, h].every(Number.isFinite))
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
  const results: object[] = [];
  for (const seat of [1, 2, 3, 4] as const) {
    const frame = cornerFrame(seat),
      side = seat === 1 || seat === 3 ? 1 : -1;
    const x = new THREE.Vector3(frame.inward.x, frame.inward.y, frame.inward.z);
    const y = new THREE.Vector3(frame.normal.x, frame.normal.y, frame.normal.z);
    const z = new THREE.Vector3().crossVectors(x, y);
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    const shape = new RAPIER.Cuboid(0.004, 0.01, 0.006);
    const hits = new Map<number, object>();
    for (let step = 0; step <= 55; step++) {
      const position = cornerPoint(
        frame,
        u - 0.027 + step * 0.001,
        side * s,
        h,
      );
      game.world.forEachCollider((other) => {
        if (other.isSensor()) return;
        const contact = other.contactShape(shape, position, rotation, 0);
        if (contact && contact.distance < -0.0001)
          hits.set(other.handle, {
            name: names.get(other.handle) ?? "other",
            step,
            depth: contact.distance,
            at: other.translation(),
          });
      });
    }
    results.push({ seat, hits: [...hits.values()] });
  }
  process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
} finally {
  game.dispose();
}
