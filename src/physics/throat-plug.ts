import type RAPIER from "@dimforge/rapier3d-compat";
import { verticalPrism, type CornerFiller, type Point } from "./corner-filler";

/**
 * Half-plan of the +x plug, angle increasing in the x-z plane. The apex
 * points at the table centre on the z = 0 midline; the flanks keep about
 * 8 mm clear of the ball paths leaving both neighbouring shooter lanes.
 */
const PLUG: readonly Point[] = [
  { x: 0.93, z: -0.04 },
  { x: 0.97, z: -0.04 },
  { x: 0.97, z: 0.04 },
  { x: 0.93, z: 0.04 },
  { x: 0.87, z: 0 },
];
/** Below the crown, and level with the lane rail tops. */
const BOTTOM = -0.04;
const TOP = 0.11;

/**
 * Visible solid plugs sealing the gap between the two shooter-lane exits
 * at each side midpoint. The crown's z = 0 ridge runs straight into that
 * gap, and the enclosed bay behind it has no exit a resting ball can
 * reach, so without the plug most launched balls end up parked there.
 * The apex splits balls rolling down the ridge onto the lane faces, which
 * fall away toward the corners.
 */
export function installThroatPlugs(world: RAPIER.World): CornerFiller[] {
  return ([-1, 1] as const).map((side) => {
    const polygon = side === 1 ? PLUG : [...PLUG].reverse();
    return verticalPrism(
      world,
      polygon.map((p) => ({ x: side * p.x, z: p.z })),
      BOTTOM,
      TOP,
    );
  });
}
