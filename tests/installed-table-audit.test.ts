import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { auditInstalledTable } from "../src/table/installed-audit";

beforeAll(async () => {
  await RAPIER.init();
});

describe("installed table audit", () => {
  it("checks the actual greybox inventory without claiming route validation", () => {
    const game = new GameSimulation(null, 4, 144);
    try {
      expect(auditInstalledTable(game)).toEqual([]);
    } finally {
      game.dispose();
    }
  });
  it("detects a missing flipper, duplicate ID, and removed physical collider", () => {
    const game = new GameSimulation(null, 4, 144);
    try {
      game.flippers.pop();
      game.flippers[1].id = game.flippers[0].id;
      game.world.removeCollider(game.bumpers[0].collider, true);
      game.ramps[2].geometry.cover.setEnabled(false);
      const errors = auditInstalledTable(game);
      expect(errors).toEqual(
        expect.arrayContaining([
          "flippers: expected 16, found 15",
          `duplicate or empty feature ID: ${game.flippers[0].id}`,
          `${game.bumpers[0].id}: invalid collider`,
          "player 4 right upper flipper: expected 1, found 0",
          "ramp-3: collider is disabled",
        ]),
      );
    } finally {
      game.dispose();
    }
  });
  it("rejects disabled, foreign, and incomplete shooter hardware without trapping", () => {
    const game = new GameSimulation(null, 4, 144);
    const foreign = new RAPIER.World({ x: 0, y: 0, z: 0 });
    const original = game.bumpers[1].collider;
    try {
      game.bumpers[0].collider.setEnabled(false);
      (game.bumpers[1] as { collider: RAPIER.Collider }).collider =
        foreign.createCollider(RAPIER.ColliderDesc.ball(0.02));
      const lane = game.lanes[0];
      game.world.removeCollider(lane.colliders[0], true);
      game.world.removeCollider(lane.plunger.body.collider(0), true);
      const errors = auditInstalledTable(game);
      expect(errors).toEqual(
        expect.arrayContaining([
          `${game.bumpers[0].id}: collider is disabled`,
          `${game.bumpers[1].id}: collider belongs to another world`,
          "shooter-1: invalid collider",
          "shooter-1: expected one plunger collider",
        ]),
      );
    } finally {
      (game.bumpers[1] as { collider: RAPIER.Collider }).collider = original;
      foreign.free();
      game.dispose();
    }
  });
  it("detects disabled actuator bodies and omitted shooter component roles", () => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const flipper = game.flippers[0];
      flipper.physics.body.setEnabled(false);
      const lane = game.lanes[0];
      const floor = lane.floorColliders.pop()!;
      lane.colliders.splice(lane.colliders.indexOf(floor), 1);
      game.world.removeCollider(floor, true);
      lane.innerRailSegments.length = 0;
      expect(auditInstalledTable(game)).toEqual(
        expect.arrayContaining([
          `${flipper.id}: parent body is disabled or invalid`,
          "shooter-1: missing floor",
          "shooter-1: missing inner rail",
        ]),
      );
    } finally {
      game.dispose();
    }
  });
  it("rejects assigning the same shooter collider to different physical roles", () => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const lane = game.lanes[0];
      const missing = lane.innerRailSegments[0];
      lane.colliders.splice(lane.colliders.indexOf(missing), 1);
      game.world.removeCollider(missing, true);
      lane.innerRailSegments[0] = lane.outerRailSegments[0];
      expect(auditInstalledTable(game)).toContain(
        "shooter-1: collider assigned to multiple component roles",
      );
    } finally {
      game.dispose();
    }
  });
  it("detects a removed segment of a split shooter rail", () => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const lane = game.lanes[0];
      const missing = lane.outerRailSegments.pop()!;
      lane.colliders.splice(lane.colliders.indexOf(missing), 1);
      game.world.removeCollider(missing, true);
      expect(auditInstalledTable(game)).toContain(
        "shooter-1 outer rail segments: expected 2, found 1",
      );
    } finally {
      game.dispose();
    }
  });
  it("detects a flipper with an omitted physical end cap", () => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const flipper = game.flippers[0];
      const colliders = flipper.physics.colliders as RAPIER.Collider[];
      game.world.removeCollider(colliders.pop()!, true);
      expect(auditInstalledTable(game)).toEqual(
        expect.arrayContaining([
          `${flipper.id} colliders: expected 3, found 2`,
          `${flipper.id} attached colliders: expected 3, found 2`,
        ]),
      );
    } finally {
      game.dispose();
    }
  });
});
