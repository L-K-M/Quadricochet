import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
beforeAll(async () => {
  await RAPIER.init();
});
describe("greybox hardware clearance", () => {
  it("keeps bumper bodies clear of moving flippers and shooter lanes", () => {
    const game = new GameSimulation();
    try {
      for (const f of game.flippers) f.physics.setPressed(true);
      for (let i = 0; i < 17 * game.microsteps; i++) {
        for (const f of game.flippers) f.physics.advance();
        game.world.step();
        for (const bumper of [
          ...game.bumpers,
          ...game.slings,
          ...game.spinners,
          ...game.banks.flatMap((bank) => bank.targets),
        ]) {
          for (const f of game.flippers)
            for (const c of f.physics.colliders) {
              const hit = bumper.collider.contactCollider(c, 0);
              expect(hit === null || hit.distance >= -0.0001).toBe(true);
            }
          for (const lane of game.lanes)
            for (const c of lane.colliders) {
              const hit = bumper.collider.contactCollider(c, 0);
              expect(hit === null || hit.distance >= -0.0001).toBe(true);
            }
        }
      }
    } finally {
      game.dispose();
    }
  });
});
it("keeps fixed scoring hardware mutually clear", () => {
  const game = new GameSimulation();
  try {
    const hardware = [
      ...game.bumpers,
      ...game.slings,
      ...game.spinners,
      ...game.banks.flatMap((bank) => bank.targets),
    ];
    for (let i = 0; i < hardware.length; i++)
      for (let j = i + 1; j < hardware.length; j++) {
        const contact = hardware[i].collider.contactCollider(
          hardware[j].collider,
          0,
        );
        expect(contact === null || contact.distance >= -0.0001).toBe(true);
      }
  } finally {
    game.dispose();
  }
});
