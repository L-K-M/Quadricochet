import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([0, 1, 2, 3])(
  "keeps the candidate angled plate clear through route %s",
  (route) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 960;
    try {
      const lab = new CrossoverLab(world, {
        continuousInlets: true,
        pusherSlope: 1.1,
      });
      const gates = [...lab.inlets, ...lab.outlets];
      for (const gate of gates) gate.requestOpen(true);
      for (let i = 0; i < 120; i++) {
        for (const gate of gates) gate.step(world.timestep, []);
        world.step();
      }
      expect(gates.every((gate) => gate.openness > 0.999)).toBe(true);
      lab.selectGuide(route);
      for (let i = 0; i < 320; i++) {
        lab.stepGuide(world.timestep, []);
        world.step();
      }
      expect(lab.guideReady).toBe(true);
      const pusher = lab.pocketPushers[route];
      pusher.stage();
      let drove = false;
      for (let i = 0; i < 1000; i++) {
        if (pusher.phase === "staged") {
          pusher.drive();
          drove = true;
        }
        pusher.step(world.timestep, []);
        world.step();
        const collisions: number[] = [];
        world.forEachCollider((other) => {
          if (
            other.handle !== pusher.collider.handle &&
            pusher.collider.intersectsShape(
              other.shape,
              other.translation(),
              other.rotation(),
            )
          )
            collisions.push(other.handle);
        });
        expect(collisions).toEqual([]);
        if (drove && pusher.phase === "parked") break;
      }
      expect(drove).toBe(true);
      expect(pusher.phase).toBe("parked");
    } finally {
      world.free();
    }
  },
);
