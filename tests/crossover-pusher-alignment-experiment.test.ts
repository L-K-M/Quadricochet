import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  [0, 1, 2, 3].flatMap((index) =>
    [-0.002, 0.002].flatMap((dx) =>
      [-0.002, 0.002].map((dz) => [index, dx, dz] as const),
    ),
  ),
)(
  "checks the offset pusher sweep for corner %s, x %s, z %s",
  (index, dx, dz) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world, { continuousInlets: true });
      const gates = [...lab.inlets, ...lab.outlets];
      for (const gate of gates) gate.requestOpen(true);
      for (let step = 0; step < 60; step++) {
        for (const gate of gates) gate.step(world.timestep, []);
        world.step();
      }
      lab.selectGuide(index);
      for (let step = 0; step < 160; step++) {
        lab.stepGuide(world.timestep, []);
        world.step();
      }
      const sx = index === 0 || index === 3 ? -1 : 1,
        sz = index < 2 ? -1 : 1;
      const pusher = lab.pocketPushers[index];
      pusher.align({ x: sx * 0.16845 + dx, y: 0.25, z: sz * 0.112 + dz });
      pusher.stage();
      const collisions = new Map<number, object>();
      for (let step = 0; step < 1200; step++) {
        if (pusher.phase === "staged") pusher.drive();
        pusher.step(world.timestep, []);
        world.step();
        world.forEachCollider((other) => {
          if (
            other.handle !== pusher.collider.handle &&
            pusher.collider.intersectsShape(
              other.shape,
              other.translation(),
              other.rotation(),
            )
          ) {
            const distance = pusher.collider.contactCollider(
              other,
              0.001,
            )?.distance;
            const previous = collisions.get(other.handle) as
              { distance: number } | undefined;
            if (
              distance !== undefined &&
              (!previous || distance < previous.distance)
            )
              collisions.set(other.handle, {
                handle: other.handle,
                position: other.translation(),
                distance,
                step,
                phase: pusher.phase,
                inlet: lab.inlets.findIndex(
                  (gate) => gate.collider.handle === other.handle,
                ),
                outlet: lab.outlets.findIndex(
                  (gate) => gate.collider.handle === other.handle,
                ),
                guide: lab
                  .guideColliders()
                  .findIndex((part) => part.handle === other.handle),
                track: lab.inletTracks.findIndex((parts) =>
                  parts.some((part) => part.collider.handle === other.handle),
                ),
              });
          }
        });
        if (pusher.phase === "parked") break;
      }
      expect(
        [...collisions.values()],
        `corner ${index + 1}, x ${dx}, z ${dz}`,
      ).toEqual([]);
      expect(pusher.phase).toBe("parked");
    } finally {
      world.free();
    }
  },
  30000,
);
