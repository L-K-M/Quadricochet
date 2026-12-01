import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame, cornerPoint } from "../src/table/corners";

// Placement scout only: an empty ball envelope is not a tray, feed route,
// moving-part clearance proof, or acceptance test.
await RAPIER.init();
const game = new GameSimulation(null, 4, 144);
try {
  const sphere = new RAPIER.Ball(0.0135);
  const rotation = { x: 0, y: 0, z: 0, w: 1 };
  const candidates: { u: number; s: number; minPeerGap: number }[] = [];
  for (let u = 0.25; u <= 0.34 + 1e-8; u += 0.005)
    for (let s = 0.325; s <= 0.405 + 1e-8; s += 0.005) {
      const points = ([1, 2, 3, 4] as const).map((seat) =>
        cornerPoint(
          cornerFrame(seat),
          u,
          (seat === 1 || seat === 3 ? 1 : -1) * s,
          0.0235,
        ),
      );
      let clear = true;
      for (const p of points) {
        if (Math.abs(p.x) + 0.0135 > 1.2 || Math.abs(p.z) + 0.0135 > 0.675)
          clear = false;
        game.world.forEachCollider((collider) => {
          if (collider.isSensor()) return;
          const contact = collider.contactShape(sphere, p, rotation, 0);
          if (contact && contact.distance < -0.0005) clear = false;
        });
      }
      let minPeerGap = Infinity;
      for (let i = 0; i < points.length; i++)
        for (let j = i + 1; j < points.length; j++)
          minPeerGap = Math.min(
            minPeerGap,
            Math.hypot(
              points[i].x - points[j].x,
              points[i].y - points[j].y,
              points[i].z - points[j].z,
            ) - 0.027,
          );
      if (clear && minPeerGap >= 0.0135) candidates.push({ u, s, minPeerGap });
    }
  const frame = cornerFrame(1);
  const x = new THREE.Vector3(frame.inward.x, frame.inward.y, frame.inward.z);
  const y = new THREE.Vector3(frame.normal.x, frame.normal.y, frame.normal.z);
  const z = new THREE.Vector3().crossVectors(x, y);
  const orientation = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(x, y, z),
  );
  const sample = [
    { id: "floor", u: 0.3, s: 0.35, h: 0.005, hx: 0.05, hy: 0.005, hz: 0.025 },
    {
      id: "inner-guide",
      u: 0.3,
      s: 0.32,
      h: 0.025,
      hx: 0.05,
      hy: 0.025,
      hz: 0.003,
    },
    {
      id: "outer-guide",
      u: 0.3,
      s: 0.38,
      h: 0.025,
      hx: 0.05,
      hy: 0.025,
      hz: 0.003,
    },
    {
      id: "backstop",
      u: 0.36,
      s: 0.35,
      h: 0.025,
      hx: 0.003,
      hy: 0.025,
      hz: 0.025,
    },
  ];
  const collisions: object[] = [];
  for (const part of sample) {
    const p = cornerPoint(frame, part.u, part.s, part.h);
    const shape = new RAPIER.Cuboid(part.hx, part.hy, part.hz);
    game.world.forEachCollider((collider) => {
      const contact = collider.contactShape(shape, p, orientation, 0);
      if (contact && contact.distance < -0.0001)
        collisions.push({
          part: part.id,
          depth: contact.distance,
          type: collider.shape.type,
          position: collider.translation(),
        });
    });
  }
  process.stdout.write(
    `${JSON.stringify({ count: candidates.length, candidates, sampleCollisions: collisions }, null, 2)}\n`,
  );
} finally {
  game.dispose();
}
