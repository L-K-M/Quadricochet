import { cornerFrame, cornerPoint } from "../table/corners";
import type { PlayerId } from "../core/scoring";
import { sweptSwitch, type SwitchPlane, type Vec3 } from "./swept-switch";
export function drainPlane(player: PlayerId): SwitchPlane {
  const f = cornerFrame(player);
  return {
    center: cornerPoint(f, -0.0175, 0),
    normal: { x: -f.normal.x, y: -f.normal.y, z: -f.normal.z },
    horizontal: f.right,
    vertical: f.inward,
    halfWidth: 0.03,
    halfHeight: 0.0325,
    direction: 1,
  };
}
/** Center must cross below the aperture in its local plane; a high flyover cannot trigger. */
export function drainCrossing(
  from: Vec3,
  to: Vec3,
  player: PlayerId,
): number | null {
  return sweptSwitch(from, to, drainPlane(player), 0);
}
