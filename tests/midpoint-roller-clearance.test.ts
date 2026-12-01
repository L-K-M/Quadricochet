import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { MidpointRollerLab } from "../src/physics/midpoint-roller-lab";
import { sweptCuboids } from "./helpers/swept-cuboids";

beforeAll(async () => {
  await RAPIER.init();
});

it("checks the roller experiment against assembled service and overflow hardware", () => {
  const game = new GameSimulation(null, 4, 144, 0, 2, true, true, true);
  try {
    for (const b of game.getBallBodies()) game.world.removeRigidBody(b.body);
    const existing: RAPIER.Collider[] = [];
    game.world.forEachCollider((part) => {
      if (!part.isSensor()) existing.push(part);
    });
    const labs = [
      new MidpointRollerLab(game.world, -1, game.kickers[0]),
      new MidpointRollerLab(game.world, 1, game.kickers[1]),
    ];
    game.world.propagateModifiedBodyPositionsToColliders();
    const overlaps: object[] = [];
    for (const lab of labs)
      for (const [index, roller] of lab.rollers.entries()) {
        for (const other of existing) {
          if (!other.isValid()) continue;
          const a = roller.contactCollider(other, 0),
            b = other.contactCollider(roller, 0);
          if (a && b && a.distance < -0.0001 && b.distance < -0.0001)
            overlaps.push({
              side: lab.side,
              index,
              position: roller.translation(),
              other: other.translation(),
              depth: Math.max(a.distance, b.distance),
            });
        }
      }
    expect(overlaps).toEqual([]);
    for (const lab of labs) {
      for (const [i, roller] of lab.rollers.entries()) {
        const p = roller.translation();
        for (const other of lab.rollers.slice(i + 1)) {
          const q = other.translation();
          expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.00601);
        }
        for (const box of [
          ...lab.rails,
          lab.center.requireCollider(),
          ...lab.stops.map((s) => s.collider),
        ]) {
          const q = box.translation(),
            half = box.halfExtents()!;
          const dx = Math.max(0, Math.abs(p.x - q.x) - half.x),
            dz = Math.max(0, Math.abs(p.z - q.z) - half.z),
            yGap = Math.abs(p.y - q.y) - half.y - 0.006;
          expect(yGap >= -0.00001 || Math.hypot(dx, dz) >= 0.00299).toBe(true);
        }
      }
      for (const stop of lab.stops) {
        const boxes = [
          ...existing.filter(
            (part) =>
              part.isValid() && part.shape.type === RAPIER.ShapeType.Cuboid,
          ),
          ...labs.flatMap((other) => [
            ...other.rails,
            other.center.requireCollider(),
          ]),
          ...labs.flatMap((other) =>
            other.stops.map((blade) => blade.collider),
          ),
        ];
        for (const box of boxes) {
          if (box.handle === stop.collider.handle) continue;
          expect(
            sweptCuboids(stop.collider, box, { x: 0, y: 0.08, z: 0 }),
          ).toBeNull();
        }
        const p = stop.collider.translation(),
          half = stop.collider.halfExtents()!;
        for (const roller of lab.rollers) {
          const q = roller.translation(),
            dx = Math.max(0, Math.abs(p.x - q.x) - half.x),
            dz = Math.max(0, Math.abs(p.z - q.z) - half.z);
          // The blade moves vertically; this horizontal gap holds throughout.
          expect(Math.hypot(dx, dz) - 0.003).toBeGreaterThan(0.00001);
        }
      }
    }
  } finally {
    game.dispose();
  }
}, 30000);
