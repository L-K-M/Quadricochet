import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { collaredHeight } from "../src/table/collared-height";
import {
  CENTER_DISC_RADIUS,
  cornerToWorld,
  insertSpots,
} from "../src/ui/playfield-art";

beforeAll(async () => {
  await RAPIER.init();
});

/** Painted ring drawn around every insert, beyond the lens radius. */
const SURROUND = 0.0062;

it("keeps every lamp insert clear of the resting hardware", () => {
  const game = new GameSimulation(null, 4, 144);
  const spots = [
    ...insertSpots(),
    { x: 0, z: 0, radius: CENTER_DISC_RADIUS - SURROUND, player: null },
  ];
  const conflicts: string[] = [];
  for (const spot of spots) {
    // A column from just above the crown to above the tallest rubber, so
    // anything standing over the insert, flippers included, is found.
    const halfHeight = 0.03,
      bottom = collaredHeight(spot.x, spot.z) + 0.006;
    game.world.intersectionsWithShape(
      { x: spot.x, y: bottom + halfHeight, z: spot.z },
      { x: 0, y: 0, z: 0, w: 1 },
      new RAPIER.Cylinder(halfHeight, spot.radius + SURROUND),
      (other) => {
        if (other.handle !== game.crownCollider.handle && !other.isSensor())
          conflicts.push(
            `${spot.player ?? "center"} at (${spot.x.toFixed(3)}, ${spot.z.toFixed(3)}) meets fixed hardware`,
          );
        return true;
      },
    );
  }
  expect(conflicts).toEqual([]);
});

it("never lets two insert surrounds overlap", () => {
  const spots = insertSpots();
  for (let i = 0; i < spots.length; i++)
    for (let j = i + 1; j < spots.length; j++) {
      const gap =
        Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z) -
        spots[i].radius -
        spots[j].radius -
        2 * SURROUND;
      expect(gap, `inserts ${i} and ${j}`).toBeGreaterThan(0.002);
    }
});

it("mirrors each corner's art across both table axes", () => {
  for (const [u, s] of [
    [0.2, 0],
    [0.5, 0.12],
    [0.62, -0.05],
  ]) {
    const p1 = cornerToWorld(1, u, s);
    const p2 = cornerToWorld(2, u, -s);
    const p3 = cornerToWorld(3, u, s);
    const p4 = cornerToWorld(4, u, -s);
    for (const [other, sx, sz] of [
      [p2, -1, 1],
      [p3, -1, -1],
      [p4, 1, -1],
    ] as const) {
      expect(other.x).toBeCloseTo(sx * p1.x, 9);
      expect(other.z).toBeCloseTo(sz * p1.z, 9);
    }
  }
});
