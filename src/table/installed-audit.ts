import type RAPIER from "@dimforge/rapier3d-compat";
import type { GameSimulation } from "../simulation/game";
import { HALF_DEPTH, HALF_WIDTH } from "./crown";

/**
 * Inspect hardware actually installed in the current greybox. This is a
 * structural check only: it does not certify routes, clearance or symmetry.
 */
export function auditInstalledTable(game: GameSimulation): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const colliderHandles = new Set<number>();
  const claim = (id: string, colliders: readonly RAPIER.Collider[]) => {
    if (!id || ids.has(id)) errors.push(`duplicate or empty feature ID: ${id}`);
    ids.add(id);
    if (!colliders.length) errors.push(`${id}: no physical collider`);
    for (const collider of colliders) {
      if (!collider.isValid()) {
        errors.push(`${id}: invalid collider`);
        continue;
      }
      if (game.world.getCollider(collider.handle) !== collider) {
        errors.push(`${id}: collider belongs to another world`);
        continue;
      }
      if (!collider.isEnabled()) errors.push(`${id}: collider is disabled`);
      const parent = collider.parent();
      if (parent && (!parent.isValid() || !parent.isEnabled()))
        errors.push(`${id}: parent body is disabled or invalid`);
      if (colliderHandles.has(collider.handle))
        errors.push(`${id}: collider is shared with another feature`);
      colliderHandles.add(collider.handle);
      const p = collider.translation();
      const q = collider.rotation();
      if (
        ![p.x, p.y, p.z].every(Number.isFinite) ||
        Math.abs(p.x) > HALF_WIDTH ||
        Math.abs(p.z) > HALF_DEPTH ||
        p.y < -0.5 ||
        p.y > 0.45
      )
        errors.push(`${id}: collider anchor lies outside the cabinet envelope`);
      if (
        ![q.x, q.y, q.z, q.w].every(Number.isFinite) ||
        Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) > 0.001
      )
        errors.push(`${id}: collider rotation is invalid`);
      if (collider.isSensor()) errors.push(`${id}: collider is only a sensor`);
    }
  };
  const checkCount = (name: string, actual: number, expected: number) => {
    if (actual !== expected)
      errors.push(`${name}: expected ${expected}, found ${actual}`);
  };
  checkCount("flippers", game.flippers.length, 16);
  checkCount("slingshots", game.slings.length, 8);
  checkCount("pop bumpers", game.bumpers.length, 12);
  checkCount("spinner rotors", game.spinners.length, 4);
  checkCount("return ramps", game.ramps.length, 4);
  checkCount("target banks", game.banks.length, 4);
  checkCount("shooter lanes", game.lanes.length, 4);
  for (const flipper of game.flippers) {
    const expected = `${flipper.player}-${flipper.side}-${flipper.upper ? "upper" : "lower"}`;
    if (flipper.id !== expected)
      errors.push(`${flipper.id}: expected flipper ID ${expected}`);
    checkCount(`${flipper.id} colliders`, flipper.physics.colliders.length, 3);
    const body = flipper.physics.body;
    if (!body.isValid() || game.world.getRigidBody(body.handle) !== body)
      errors.push(`${flipper.id}: invalid or foreign actuator body`);
    else {
      checkCount(`${flipper.id} attached colliders`, body.numColliders(), 3);
      for (const collider of flipper.physics.colliders)
        if (collider.isValid() && collider.parent() !== body)
          errors.push(`${flipper.id}: collider is attached to another body`);
    }
    claim(flipper.id, flipper.physics.colliders);
  }
  for (const sling of game.slings) claim(sling.id, [sling.collider]);
  for (const bumper of game.bumpers) claim(bumper.id, [bumper.collider]);
  for (const spinner of game.spinners)
    claim(`spinner-${spinner.player}`, [spinner.collider]);
  for (const ramp of game.ramps) {
    if (ramp.id !== `ramp-${ramp.player}`)
      errors.push(`${ramp.id}: expected ramp ID ramp-${ramp.player}`);
    claim(ramp.id, [ramp.geometry.track, ramp.geometry.cover]);
  }
  checkCount("lock lanes", game.lockControllers.length, 4);
  for (const lock of game.lockControllers)
    claim(lock.id, lock.hardware.colliders);
  for (const bank of game.banks) {
    checkCount(`target bank ${bank.player}`, bank.targets.length, 3);
    for (const [index, target] of bank.targets.entries()) {
      const expected = `target-${bank.player}-${index}`;
      if (target.id !== expected)
        errors.push(`${target.id}: expected target ID ${expected}`);
      claim(target.id, [target.collider]);
    }
  }
  checkCount(
    "center pop bumpers",
    game.bumpers.filter((b) => b.id.startsWith("pop-center-")).length,
    4,
  );
  for (const lane of game.lanes) {
    const id = `shooter-${lane.player}`;
    const body = lane.plunger.body;
    const colliders = [...lane.colliders, lane.flap.collider];
    checkCount(`${id} floor segments`, lane.floorColliders.length, 1);
    checkCount(`${id} inner rail segments`, lane.innerRailSegments.length, 1);
    checkCount(
      `${id} outer rail segments`,
      lane.outerRailSegments.length,
      lane.feedOpening ? 2 : 1,
    );
    checkCount(`${id} roofs`, lane.roof ? 1 : 0, lane.feedOpening ? 1 : 0);
    const roleHandles = new Set<number>();
    for (const [role, parts] of [
      ["floor", lane.floorColliders],
      ["inner rail", lane.innerRailSegments],
      ["outer rail", lane.outerRailSegments],
      ["roof", lane.roof ? [lane.roof] : []],
      ["exit lip", [lane.exitLip]],
    ] as const) {
      if (!parts.length && (role !== "roof" || lane.feedOpening))
        errors.push(`${id}: missing ${role}`);
      for (const part of parts) {
        if (!lane.colliders.includes(part))
          errors.push(`${id}: ${role} is not in the installed collider list`);
        if (roleHandles.has(part.handle))
          errors.push(`${id}: collider assigned to multiple component roles`);
        roleHandles.add(part.handle);
      }
    }
    for (const collider of lane.colliders)
      if (!roleHandles.has(collider.handle))
        errors.push(`${id}: installed collider has no component role`);
    if (!body.isValid() || game.world.getRigidBody(body.handle) !== body)
      errors.push(`${id}: invalid or foreign plunger body`);
    else if (body.numColliders() !== 1)
      errors.push(`${id}: expected one plunger collider`);
    else colliders.push(body.collider(0));
    claim(id, colliders);
  }
  for (const player of [1, 2, 3, 4] as const) {
    for (const side of [-1, 1] as const) {
      checkCount(
        `player ${player} sling ${side}`,
        game.slings.filter((s) => s.id === `sling-${player}-${side}`).length,
        1,
      );
      checkCount(
        `player ${player} pop ${side}`,
        game.bumpers.filter((b) => b.id === `pop-${player}-${side}`).length,
        1,
      );
    }
    for (const side of ["left", "right"] as const)
      for (const upper of [false, true]) {
        const matches = game.flippers.filter(
          (f) => f.player === player && f.side === side && f.upper === upper,
        );
        checkCount(
          `player ${player} ${side} ${upper ? "upper" : "lower"} flipper`,
          matches.length,
          1,
        );
      }
    checkCount(
      `player ${player} spinner`,
      game.spinners.filter((s) => s.player === player).length,
      1,
    );
    checkCount(
      `player ${player} return ramp`,
      game.ramps.filter((r) => r.player === player).length,
      1,
    );
    checkCount(
      `player ${player} target bank`,
      game.banks.filter((b) => b.player === player).length,
      1,
    );
    checkCount(
      `player ${player} shooter`,
      game.lanes.filter((lane) => lane.player === player).length,
      1,
    );
  }
  return errors;
}
