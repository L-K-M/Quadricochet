import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame, cornerPoint } from "../src/table/corners";

// Static sphere, center-ray and candidate support probes are packaging scouts.
// No rendered visibility, transfer route, moving clearance, or same-tick
// recovery is implied.
await RAPIER.init();
const game = new GameSimulation(null, 4, 144, 0, 4, true);
try {
  const sphere = new RAPIER.Ball(0.0135);
  const rotation = { x: 0, y: 0, z: 0, w: 1 };
  const primary = game.serviceTrays.map((tray) => tray.ballStart);
  const transparent = new Set([
    ...game.serviceTrays.map((tray) => tray.roof.handle),
    ...game.lanes.flatMap((lane) => (lane.roof ? [lane.roof.handle] : [])),
  ]);
  const candidates: {
    u: number;
    s: number;
    h: number;
    minimumGap: number;
    overheadCenterRaysClear: boolean;
    sampleSupportClear: boolean;
  }[] = [];
  for (let h = 0.0235; h <= 0.2235 + 1e-8; h += 0.025)
    for (let u = 0.22; u <= 0.42 + 1e-8; u += 0.01)
      for (let s = 0.28; s <= 0.44 + 1e-8; s += 0.01) {
        const points = ([1, 2, 3, 4] as const).map((seat) =>
          cornerPoint(
            cornerFrame(seat),
            u,
            (seat === 1 || seat === 3 ? 1 : -1) * s,
            h,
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
        const all = [...primary, ...points];
        let minimumGap = Infinity;
        for (let i = 0; i < all.length; i++)
          for (let j = i + 1; j < all.length; j++)
            minimumGap = Math.min(
              minimumGap,
              Math.hypot(
                all[i].x - all[j].x,
                all[i].y - all[j].y,
                all[i].z - all[j].z,
              ) - 0.027,
            );
        if (clear && minimumGap >= 0.01) {
          // A center ray is a conservative geometry probe, not a rendered
          // visibility proof: some collision-only shapes are not drawn.
          let overheadCenterRaysClear = true;
          for (const p of points) {
            const ray = new RAPIER.Ray(
              { x: p.x, y: 0.449, z: p.z },
              { x: 0, y: -1, z: 0 },
            );
            const distance = 0.449 - p.y - 0.0135;
            game.world.forEachCollider((collider) => {
              if (collider.isSensor() || transparent.has(collider.handle))
                return;
              const hit = collider.castRay(ray, distance, true);
              if (hit >= 0 && hit <= distance) overheadCenterRaysClear = false;
            });
          }
          let sampleSupportClear = overheadCenterRaysClear;
          if (overheadCenterRaysClear) {
            const previousParts: {
              seat: number;
              shape: RAPIER.Cuboid;
              position: { x: number; y: number; z: number };
              rotation: THREE.Quaternion;
            }[] = [];
            for (const seat of [1, 2, 3, 4] as const) {
              const frame = cornerFrame(seat);
              const x = new THREE.Vector3(
                frame.inward.x,
                frame.inward.y,
                frame.inward.z,
              );
              const y = new THREE.Vector3(
                frame.normal.x,
                frame.normal.y,
                frame.normal.z,
              );
              const z = new THREE.Vector3().crossVectors(x, y);
              const orientation = new THREE.Quaternion().setFromRotationMatrix(
                new THREE.Matrix4().makeBasis(x, y, z),
              );
              const side = seat === 1 || seat === 3 ? 1 : -1;
              const parts = [
                { u, s, h: h - 0.0185, half: [0.022, 0.005, 0.022] },
                { u, s: s + 0.025, h: h + 0.0115, half: [0.022, 0.025, 0.003] },
                { u, s: s - 0.025, h: h + 0.0115, half: [0.022, 0.025, 0.003] },
                { u: u + 0.025, s, h: h + 0.0115, half: [0.003, 0.025, 0.022] },
              ];
              for (const part of parts) {
                const position = cornerPoint(
                  frame,
                  part.u,
                  side * part.s,
                  part.h,
                );
                const shape = new RAPIER.Cuboid(
                  part.half[0],
                  part.half[1],
                  part.half[2],
                );
                game.world.forEachCollider((collider) => {
                  if (collider.isSensor()) return;
                  const contact = collider.contactShape(
                    shape,
                    position,
                    orientation,
                    0,
                  );
                  if (contact && contact.distance < -0.0001)
                    sampleSupportClear = false;
                });
                for (const previous of previousParts) {
                  if (previous.seat === seat) continue;
                  const contact = shape.contactShape(
                    position,
                    orientation,
                    previous.shape,
                    previous.position,
                    previous.rotation,
                    0,
                  );
                  if (contact && contact.distance < -0.0001)
                    sampleSupportClear = false;
                }
                previousParts.push({
                  seat,
                  shape,
                  position,
                  rotation: orientation,
                });
              }
              if (!sampleSupportClear) break;
            }
          }
          candidates.push({
            u,
            s,
            h,
            minimumGap,
            overheadCenterRaysClear,
            sampleSupportClear,
          });
        }
      }
  candidates.sort((a, b) => a.h - b.h || a.u - b.u || a.s - b.s);
  process.stdout.write(
    `${JSON.stringify({ count: candidates.length, overheadCenterRayPasses: candidates.filter((candidate) => candidate.overheadCenterRaysClear).length, sampleSupportPasses: candidates.filter((candidate) => candidate.sampleSupportClear).length, candidates: candidates.filter((candidate) => candidate.sampleSupportClear).slice(0, process.env.OVERFLOW_ALL ? undefined : 40) }, null, 2)}\n`,
  );
} finally {
  game.dispose();
}
