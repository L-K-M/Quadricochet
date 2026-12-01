import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildReturnLab } from "../src/physics/return-lab";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import type { PlayerId } from "../src/core/scoring";

beforeAll(async () => {
  await RAPIER.init();
});
it("keeps all outlet boosters clear of the table and route hardware during their strokes", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world;
    new CrossoverLab(world, { continuousInlets: true });
    const players = [1, 2, 3, 4] as PlayerId[];
    const outlets: RAPIER.Collider[] = [];
    for (const player of players) {
      const sx = player === 1 || player === 4 ? -1 : 1,
        sz = player <= 2 ? -1 : 1;
      buildReturnLab(world, player);
      outlets.push(buildCrossfireExitLab(world, player));
      new ForkLab(
        world,
        Math.PI / 60,
        new PlanarFrame(
          { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
          sx < 0 ? 0 : Math.PI,
        ),
        COMPACT_FORK,
      );
    }
    const existing: RAPIER.Collider[] = [];
    world.forEachCollider((collider) => existing.push(collider));
    const boosters = players.map(
      (player) => new CrossfireBoosterLab(world, player),
    );
    for (let i = 0; i < boosters.length; i++) {
      const support = boosters[i].support;
      const collisions = existing.filter(
        (other) =>
          // The support is a short plate fastened to this outlet's floor.
          other.handle !== outlets[i].handle &&
          support.intersectsShape(
            other.shape,
            other.translation(),
            other.rotation(),
          ),
      );
      expect(collisions.map((c) => c.handle)).toEqual([]);
    }
    for (const booster of boosters) booster.gate.requestOpen(true);
    for (let step = 0; step < 30 * game.microsteps; step++) {
      for (const booster of boosters) booster.gate.step(world.timestep, []);
      world.step();
      for (const booster of boosters) {
        const overlaps: number[] = [];
        for (const moving of [booster.gate.collider, booster.pusher.collider])
          world.forEachCollider((other) => {
            if (
              other.handle !== moving.handle &&
              moving.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            ) {
              overlaps.push(other.handle);
              if (process.env.PACKING_TRACE)
                process.stderr.write(
                  JSON.stringify({
                    moving: moving.translation(),
                    other: other.translation(),
                    shape: other.shape.type,
                  }) + "\n",
                );
            }
          });
        if (process.env.PACKING_TRACE && overlaps.length)
          process.stderr.write(
            JSON.stringify({ step, phase: "opening", overlaps }) + "\n",
          );
        expect(overlaps).toEqual([]);
      }
    }
    for (const booster of boosters) booster.pusher.stage();
    for (let step = 0; step < 250 * game.microsteps; step++) {
      for (const booster of boosters) {
        if (booster.pusher.phase === "staged") booster.pusher.drive();
        booster.pusher.step(world.timestep, []);
      }
      world.step();
      for (const booster of boosters) {
        const overlaps: number[] = [];
        for (const moving of [booster.gate.collider, booster.pusher.collider])
          world.forEachCollider((other) => {
            if (
              other.handle !== moving.handle &&
              moving.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              overlaps.push(other.handle);
          });
        if (process.env.PACKING_TRACE && overlaps.length)
          process.stderr.write(
            JSON.stringify({ step, phase: booster.pusher.phase, overlaps }) +
              "\n",
          );
        expect(overlaps).toEqual([]);
      }
      if (boosters.every((booster) => booster.pusher.phase === "parked")) break;
    }
    expect(boosters.every((booster) => booster.pusher.phase === "parked")).toBe(
      true,
    );
  } finally {
    game.dispose();
  }
}, 60000);
