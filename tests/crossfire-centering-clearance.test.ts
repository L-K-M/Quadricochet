import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";
import { CENTERED_OUTLET } from "../src/physics/crossfire-centered-layout";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import { buildReturnLab } from "../src/physics/return-lab";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";

beforeAll(async () => {
  await RAPIER.init();
});

function projectedRange(collider: RAPIER.Collider, axis: THREE.Vector3) {
  const shape = collider.shape;
  let local: number[];
  if (shape.type === RAPIER.ShapeType.Cuboid) {
    const { x, y, z } = (shape as RAPIER.Cuboid).halfExtents;
    local = [-x, x].flatMap((u) =>
      [-y, y].flatMap((v) => [-z, z].flatMap((w) => [u, v, w])),
    );
  } else {
    expect(shape.type).toBe(RAPIER.ShapeType.ConvexPolyhedron);
    local = Array.from(collider.vertices());
    expect(local.length).toBeGreaterThan(0);
  }
  const rotation = new THREE.Quaternion().copy(collider.rotation());
  const center = axis.dot(collider.translation());
  const values: number[] = [];
  for (let i = 0; i < local.length; i += 3)
    values.push(
      center +
        axis.dot(
          new THREE.Vector3(
            local[i],
            local[i + 1],
            local[i + 2],
          ).applyQuaternion(rotation),
        ),
    );
  return { min: Math.min(...values), max: Math.max(...values) };
}

function gapAlong(a: RAPIER.Collider, b: RAPIER.Collider, axis: THREE.Vector3) {
  const ap = projectedRange(a, axis);
  const bp = projectedRange(b, axis);
  return Math.max(ap.min - bp.max, bp.min - ap.max);
}

function checkOutletWalls(wedge: RAPIER.Collider, outlet: RAPIER.Collider) {
  const vertices = outlet.vertices();
  const indices = outlet.indices();
  if (!indices) throw new Error("Expected outlet mesh indices");
  const rotation = new THREE.Quaternion().copy(outlet.rotation());
  const point = (index: number) =>
    new THREE.Vector3().fromArray(vertices, 3 * index);
  for (let i = 0; i < indices.length; i += 3) {
    const a = point(indices[i]);
    const b = point(indices[i + 1]);
    const c = point(indices[i + 2]);
    const normal = b
      .clone()
      .sub(a)
      .cross(c.clone().sub(a))
      .normalize()
      .applyQuaternion(rotation);
    // The two floor sheets are the intended mounting joint. Check the
    // actual mesh's vertical walls separately so a rail is never excluded.
    if (Math.abs(normal.y) >= 0.5) continue;
    const triangle = new RAPIER.Triangle(a, b, c);
    const hit = wedge.shape.intersectsShape(
      wedge.translation(),
      wedge.rotation(),
      triangle,
      outlet.translation(),
      outlet.rotation(),
    );
    if (!hit) continue;
    const wedgeRotation = new THREE.Quaternion().copy(wedge.rotation());
    const axes = [
      normal,
      new THREE.Vector3(1, 0, 0).applyQuaternion(wedgeRotation).normalize(),
      new THREE.Vector3(0, 1, 0).applyQuaternion(wedgeRotation).normalize(),
      new THREE.Vector3(0, 0, 1).applyQuaternion(wedgeRotation).normalize(),
    ];
    const maxGap = Math.max(
      ...axes.map((axis) => {
        const values = [a, b, c].map((vertex) =>
          axis.dot(
            vertex.clone().applyQuaternion(rotation).add(outlet.translation()),
          ),
        );
        const range = projectedRange(wedge, axis);
        return Math.max(
          range.min - Math.max(...values),
          Math.min(...values) - range.max,
        );
      }),
    );
    expect(
      maxGap,
      JSON.stringify({ a, b, c, position: wedge.translation() }),
    ).toBeGreaterThan(1e-6);
  }
}

it("checks both centered outlet wedges and both actuator strokes in all four corners", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const { world } = game;
    for (const ball of game.getBallBodies()) world.removeRigidBody(ball.body);
    new CrossoverLab(world, { continuousInlets: true });
    const players = [1, 2, 3, 4] as const;
    const outlets = players.map((player) => {
      const sx = player === 1 || player === 4 ? -1 : 1;
      const sz = player <= 2 ? -1 : 1;
      buildReturnLab(world, player);
      const outlet = buildCrossfireExitLab(world, player, false, {
        centering: true,
      });
      new ForkLab(
        world,
        Math.PI / 60,
        new PlanarFrame(
          { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
          sx < 0 ? 0 : Math.PI,
        ),
        COMPACT_FORK,
      );
      return outlet;
    });
    const boosters = players.map(
      (player) =>
        new CrossfireBoosterLab(world, player, CENTERED_OUTLET.strikerSpeed, {
          centering: true,
        }),
    );
    const solids: RAPIER.Collider[] = [];
    world.forEachCollider((collider) => {
      if (!collider.isSensor()) solids.push(collider);
    });
    const overlaps = new Map<string, object>();
    const check = (
      part: RAPIER.Collider,
      other: RAPIER.Collider,
      phase: string,
      step: number,
    ) => {
      if (part.handle === other.handle) return;
      if (
        !part.intersectsShape(
          other.shape,
          other.translation(),
          other.rotation(),
        )
      )
        return;
      const key = [part.handle, other.handle].join(":");
      if (!overlaps.has(key))
        overlaps.set(key, {
          phase,
          step,
          part: part.translation(),
          other: other.translation(),
          otherShape: other.shape.type,
          reportedDistance: part.contactCollider(other, 0)?.distance,
        });
    };
    const up = new THREE.Vector3(0, 1, 0);
    const axes = boosters.map(({ gate }) => {
      const q = new THREE.Quaternion().copy(gate.collider.rotation());
      return {
        forward: new THREE.Vector3(1, 0, 0).applyQuaternion(q).normalize(),
        side: new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize(),
      };
    });
    for (const [index, booster] of boosters.entries()) {
      expect(booster.supports).toHaveLength(2);
      const [left, right] = booster.supports;
      // The two halves intentionally meet at their center seam.
      expect(gapAlong(left, right, axes[index].side)).toBeGreaterThanOrEqual(
        -1e-7,
      );
      for (const wedge of booster.supports) {
        checkOutletWalls(wedge, outlets[index]);
        for (const other of solids) {
          if (booster.supports.includes(other)) continue;
          if (
            other === booster.gate.collider ||
            other === booster.pusher.collider
          )
            continue;
          // This insert is fastened to its outlet floor. The other outlets
          // and route parts are still checked for intersections.
          if (other === outlets[index]) continue;
          check(wedge, other, "installed support", 0);
        }
      }
    }

    const sample = (phase: string, step: number) => {
      for (const [index, booster] of boosters.entries())
        for (const [moving, axis] of [
          [booster.gate.collider, axes[index].forward],
          [booster.pusher.collider, up],
        ] as const) {
          // The gate moves vertically in front of the wedges. The striker
          // lowers, drives and retracts above them. Prove separation from
          // the actual vertices even at poses where Rapier flags the pair.
          for (const wedge of booster.supports)
            expect(
              projectedRange(moving, axis).min -
                projectedRange(wedge, axis).max,
            ).toBeGreaterThan(1e-6);
          const center = moving.translation();
          const worldAxes = [
            new THREE.Vector3(1, 0, 0),
            up,
            new THREE.Vector3(0, 0, 1),
          ];
          const [x, y, z] = worldAxes.map((direction) => {
            const range = projectedRange(moving, direction);
            return (range.max - range.min) / 2 + 1e-6;
          });
          world.collidersWithAabbIntersectingAabb(
            center,
            { x, y, z },
            (other) => {
              if (!other.isSensor() && !booster.supports.includes(other))
                check(moving, other, phase, step);
              return true;
            },
          );
        }
    };
    world.step();
    sample("closed and parked", 0);
    for (const booster of boosters) booster.pusher.stage();
    for (let step = 0; step < 250 * game.microsteps; step++) {
      for (const booster of boosters) booster.pusher.step(world.timestep, []);
      world.step();
      sample("staging", step);
      if (boosters.every((b) => b.pusher.phase === "staged")) break;
    }
    expect(boosters.every((b) => b.pusher.phase === "staged")).toBe(true);
    for (const booster of boosters) booster.gate.requestOpen(true);
    for (let step = 0; step < 30 * game.microsteps; step++) {
      for (const booster of boosters) booster.gate.step(world.timestep, []);
      world.step();
      sample("opening", step);
    }
    expect(boosters.every((b) => b.gate.openness > 0.999)).toBe(true);

    for (const booster of boosters) booster.pusher.drive();
    for (let step = 0; step < 250 * game.microsteps; step++) {
      for (const booster of boosters) booster.pusher.step(world.timestep, []);
      world.step();
      sample("driving, retracting and parking", step);
      if (boosters.every((b) => b.pusher.phase === "parked")) break;
    }
    expect(boosters.every((b) => b.pusher.phase === "parked")).toBe(true);

    for (const booster of boosters) booster.gate.requestOpen(false);
    for (let step = 0; step < 30 * game.microsteps; step++) {
      for (const booster of boosters) booster.gate.step(world.timestep, []);
      world.step();
      sample("closing", step);
    }
    expect(boosters.every((b) => b.gate.openness < 0.001)).toBe(true);
    expect([...overlaps.values()]).toEqual([]);
  } finally {
    game.dispose();
  }
}, 60000);
