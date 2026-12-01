import type RAPIER from "@dimforge/rapier3d-compat";
import type { PlayerId } from "../core/scoring";
import { PlanarFrame } from "./planar-frame";
import { SwingGate } from "./swing-gate";

/** Experimental stop; metering, bypass, clearance and recovery are not integrated. */
export function crossoverGuardFrame(player: PlayerId): PlanarFrame {
  const sx = player === 1 || player === 4 ? -1 : 1;
  const sz = player <= 2 ? -1 : 1;
  return new PlanarFrame(
    { x: sx * 0.235, y: 0, z: sz * 0.195 },
    -Math.atan2(-sz, -sx),
  );
}

export function buildCrossoverUpstreamGuard(
  world: RAPIER.World,
  player: PlayerId,
): SwingGate {
  const side = player === 2 || player === 4 ? -1 : 1;
  return new SwingGate(
    world,
    { x: 0, y: 0.268, z: -side * 0.0205 },
    0.041,
    0.1,
    crossoverGuardFrame(player),
    side,
    0.003,
  );
}
