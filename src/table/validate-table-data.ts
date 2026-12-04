import type { GameSimulation } from "../simulation/game";
import { cornerFrame } from "./corners";
import { HALF_DEPTH, HALF_WIDTH } from "./crown";
import {
  DRAIN_S_MAX,
  DRAIN_S_MIN,
  DRAIN_U_MAX,
  DRAIN_U_MIN,
} from "./drain-aperture";

type Vec = { x: number; y: number; z: number };
const TOL = 0.006;
const near = (a: number, b: number) => Math.abs(a - b) <= TOL;

/** Project a world point into a seat's canonical tangent plane. */
function local(player: number, p: Vec): { u: number; s: number } {
  const f = cornerFrame(player as 1);
  const d = { x: p.x - f.origin.x, y: p.y - f.origin.y, z: p.z - f.origin.z };
  return {
    u: d.x * f.inward.x + d.y * f.inward.y + d.z * f.inward.z,
    s: d.x * f.right.x + d.y * f.right.y + d.z * f.right.z,
  };
}

/**
 * The installed mechanisms must sit at the canonical corner coordinates from
 * the table plan. This catches a mechanism that drifted away from the shared
 * definition without a matching change here.
 */
export function validateCanonicalAnchors(game: GameSimulation): string[] {
  const errors: string[] = [];
  for (const flipper of game.flippers) {
    const { u, s } = local(flipper.player, flipper.physics.pivot);
    const expectedU = flipper.upper ? 0.35 : 0.11;
    const expectedS =
      (flipper.side === "left" ? -1 : 1) * (flipper.upper ? 0.14 : 0.1086);
    if (!near(u, expectedU) || !near(s, expectedS))
      errors.push(
        `${flipper.id}: pivot (${u.toFixed(4)}, ${s.toFixed(4)}) is not the canonical ` +
          `(${expectedU}, ${expectedS})`,
      );
  }
  for (const sling of game.slings) {
    const match = /^sling-(\d)-(-?\d+)$/.exec(sling.id);
    if (!match) {
      errors.push(`sling ${sling.id}: unexpected feature ID`);
      continue;
    }
    const player = Number(match[1]),
      side = Number(match[2]);
    let minU = Infinity,
      maxU = -Infinity,
      minS = Infinity,
      maxS = -Infinity;
    for (let i = 0; i < sling.vertices.length; i += 3) {
      const { u, s } = local(player, {
        x: sling.vertices[i],
        y: sling.vertices[i + 1],
        z: sling.vertices[i + 2],
      });
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minS = Math.min(minS, s);
      maxS = Math.max(maxS, s);
    }
    const centerU = (minU + maxU) / 2,
      centerS = (minS + maxS) / 2;
    if (!near(centerU, 0.24) || !near(centerS, side * 0.16))
      errors.push(
        `sling ${sling.id}: face center (${centerU.toFixed(4)}, ${centerS.toFixed(4)}) ` +
          `is not the canonical (0.24, ${side * 0.16})`,
      );
    if (!near(maxU - minU, 0.1) || !near(maxS - minS, 0.06))
      errors.push(`sling ${sling.id}: face footprint is not 100x60 mm`);
  }
  for (const bumper of game.bumpers) {
    if (bumper.id.startsWith("pop-center-")) {
      const center = /^pop-center-(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/.exec(
        bumper.id,
      );
      if (!center) {
        errors.push(`bumper ${bumper.id}: unexpected feature ID`);
        continue;
      }
      const x = Number(center[1]),
        z = Number(center[2]);
      if (
        Math.abs(Math.abs(x) - 0.12) > TOL ||
        Math.abs(Math.abs(z) - 0.09) > TOL
      )
        errors.push(
          `bumper ${bumper.id}: center accent is not at +/-0.12, +/-0.09`,
        );
      continue;
    }
    const match = /^pop-(\d)-(-?\d+)$/.exec(bumper.id);
    if (!match) {
      errors.push(`bumper ${bumper.id}: unexpected feature ID`);
      continue;
    }
    const player = Number(match[1]),
      side = Number(match[2]);
    const { u, s } = local(player, bumper.center);
    if (!near(u, 0.46) || !near(s, side * 0.085))
      errors.push(
        `bumper ${bumper.id}: center (${u.toFixed(4)}, ${s.toFixed(4)}) is not the canonical ` +
          `(0.46, ${side * 0.085})`,
      );
  }
  for (const bank of game.banks) {
    const side = bank.player === 1 || bank.player === 3 ? 1 : -1;
    for (const [index, target] of bank.targets.entries()) {
      const { u, s } = local(bank.player, target.origin);
      const expectedS = side * (0.065 + index * 0.045);
      if (!near(u, 0.56) || !near(s, expectedS))
        errors.push(
          `target ${target.id}: origin (${u.toFixed(4)}, ${s.toFixed(4)}) is not the canonical ` +
            `(0.56, ${expectedS})`,
        );
    }
  }
  for (const spinner of game.spinners) {
    const side = spinner.player === 1 || spinner.player === 3 ? -1 : 1;
    const { u, s } = local(spinner.player, spinner.body.translation());
    if (!near(u, 0.5) || !near(s, side * 0.17))
      errors.push(
        `spinner ${spinner.player}: mount (${u.toFixed(4)}, ${s.toFixed(4)}) is not the canonical ` +
          `(0.5, ${side * 0.17})`,
      );
  }
  for (const lane of game.lanes) {
    const { u, s } = local(lane.player, lane.ballPosition());
    const side = lane.player === 1 || lane.player === 3 ? 1 : -1;
    // The feed-opening lane rests 12 mm inboard of the continuous lane so the
    // side feed can hand off without overlapping the outer rail.
    const expectedS = side * (lane.feedOpening ? 0.248 : 0.26);
    if (!near(u, 0.1035) || !near(s, expectedS))
      errors.push(
        `shooter ${lane.player}: rest (${u.toFixed(4)}, ${s.toFixed(4)}) is not the canonical ` +
          `(0.1035, ${expectedS})`,
      );
  }
  return errors;
}

/** The installed drain, return, shooter and feed routes must connect. */
export function validateRouteTopology(game: GameSimulation): string[] {
  const errors: string[] = [];
  for (const player of [1, 2, 3, 4] as const) {
    const frame = cornerFrame(player);
    const aperture = local(player, {
      x: frame.origin.x,
      y: frame.origin.y,
      z: frame.origin.z,
    });
    if (
      DRAIN_U_MIN > aperture.u ||
      DRAIN_U_MAX < aperture.u ||
      DRAIN_S_MIN > aperture.s ||
      DRAIN_S_MAX < aperture.s
    )
      errors.push(
        `drain ${player}: aperture center is outside the canonical mouth`,
      );
    const sump = game.sumps.filter((collider) => {
      const p = collider.translation();
      return (
        Math.abs(p.x) <= HALF_WIDTH &&
        Math.abs(p.z) <= HALF_DEPTH &&
        p.y < -0.04
      );
    });
    if (!sump.length)
      errors.push(`drain ${player}: no under-apron sump below the aperture`);
    const lane = game.lanes[player - 1];
    const feed = game.feeds[player - 1];
    const laneRest = local(player, lane.ballPosition());
    const feedStart = local(player, feed.ballStart);
    if (laneRest.u < 0.05 || laneRest.u > 0.2)
      errors.push(
        `shooter ${player}: rest ${laneRest.u.toFixed(4)} is outside the lane`,
      );
    if (feedStart.u < 0.15 || feedStart.u > 0.25)
      errors.push(
        `feed ${player}: staging ${feedStart.u.toFixed(4)} is outside the feeder pocket`,
      );
  }
  return errors;
}

/** Moving envelopes and route clearances must not intersect fixed hardware. */
export function validateClearances(game: GameSimulation): string[] {
  const errors: string[] = [];
  const fixed: {
    id: string;
    collider: import("@dimforge/rapier3d-compat").Collider;
  }[] = [];
  const push = (
    id: string,
    colliders: readonly import("@dimforge/rapier3d-compat").Collider[],
  ) => {
    for (const collider of colliders) fixed.push({ id, collider });
  };
  for (const lane of game.lanes) push(`shooter-${lane.player}`, lane.colliders);
  for (const feed of game.feeds) push(`feed-${feed.player ?? 0}`, feed.fixed);
  for (const bumper of game.bumpers) push(bumper.id, [bumper.collider]);
  for (const sling of game.slings) push(sling.id, [sling.collider]);
  for (const bank of game.banks)
    for (const target of bank.targets) push(target.id, [target.collider]);
  for (const spinner of game.spinners)
    push(`spinner-${spinner.player}`, [spinner.collider]);
  for (const flipper of game.flippers) {
    for (const collider of flipper.physics.colliders) {
      for (const part of fixed) {
        if (part.collider.handle === collider.handle) continue;
        const contact = collider.contactCollider(part.collider, 0);
        if (contact && contact.distance < -0.0001)
          errors.push(
            `${flipper.id}: rest pose intersects ${part.id} by ${(-contact.distance).toFixed(5)} m`,
          );
      }
    }
  }
  return errors;
}
