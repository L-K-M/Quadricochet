import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildCrossoverUpstreamGuard } from "../src/physics/crossover-upstream-guard";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([1, 2, 3, 4] as const)(
  "samples corner %s's upstream stop against the junction",
  (player) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      new CrossoverLab(world, {
        continuousInlets: true,
        inletCoverFraction: 0.95,
      });
      const existing: RAPIER.Collider[] = [];
      world.forEachCollider((c) => existing.push(c));
      const guard = buildCrossoverUpstreamGuard(world, player);
      guard.requestOpen(true);
      for (let step = 0; step < 55; step++) {
        guard.step(world.timestep, []);
        world.step();
        const intersections = existing.filter((other) =>
          guard.collider.intersectsShape(
            other.shape,
            other.translation(),
            other.rotation(),
          ),
        );
        if (process.env.FORK_TRACE && intersections.length)
          process.stderr.write(
            JSON.stringify({
              player,
              step,
              parts: intersections.map((other) => ({
                handle: other.handle,
                position: other.translation(),
                shape: other.shape.type,
              })),
            }) + "\n",
          );
        expect(intersections).toEqual([]);
      }
      expect(guard.openness).toBeGreaterThan(0.999);
    } finally {
      world.free();
    }
  },
  30000,
);

it("samples junction pusher strokes with all four upstream guards and longer roofs", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new CrossoverLab(world, {
      continuousInlets: true,
      inletCoverFraction: 0.95,
    });
    for (const player of [1, 2, 3, 4] as const)
      buildCrossoverUpstreamGuard(world, player);
    const gates = [...lab.inlets, ...lab.outlets];
    for (const gate of gates) gate.requestOpen(true);
    for (let step = 0; step < 60; step++) {
      for (const gate of gates) gate.step(world.timestep, []);
      world.step();
    }
    for (let route = 0; route < 4; route++) {
      lab.selectGuide(route);
      for (let step = 0; step < 160; step++) {
        lab.stepGuide(world.timestep, []);
        world.step();
      }
      const pusher = lab.pocketPushers[route];
      pusher.stage();
      for (let step = 0; step < 500; step++) {
        if (pusher.phase === "staged") pusher.drive();
        pusher.step(world.timestep, []);
        world.step();
        const overlaps: number[] = [];
        world.forEachCollider((other) => {
          if (
            other.handle !== pusher.collider.handle &&
            pusher.collider.intersectsShape(
              other.shape,
              other.translation(),
              other.rotation(),
            )
          )
            overlaps.push(other.handle);
        });
        if (process.env.FORK_TRACE && overlaps.length)
          process.stderr.write(
            JSON.stringify({ route, step, overlaps }) + "\n",
          );
        expect(overlaps).toEqual([]);
        if (pusher.phase === "parked") break;
      }
      expect(pusher.phase).toBe("parked");
    }
  } finally {
    world.free();
  }
}, 30000);
