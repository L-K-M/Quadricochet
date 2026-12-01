import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { buildCurvedTrack } from "./curved-track";

/** Uninstalled candidate linking the rerouted approach toward a reversed fork. */
export function rampTurnPoints(player: PlayerId): THREE.Vector3[] {
  if (![1, 2, 3, 4].includes(player))
    throw new RangeError("Invalid ramp turn corner");
  const sx = player === 1 || player === 4 ? 1 : -1,
    sz = player <= 2 ? 1 : -1;
  const floor = 0.25 + Math.tan(Math.PI / 60) * 0.45;
  return [
    [-0.08, 0.215, -0.54],
    [-0.0472, 0.215, -0.563],
    [-0.035, 0.225, -0.6],
    [-0.055, 0.235, -0.632],
    [-0.09, 0.245, -0.642],
    [-0.13, 0.255, -0.63],
    [-0.17, 0.265, -0.6],
    [-0.2, 0.275, -0.555],
    [-0.21, 0.28, -0.52],
    [-0.23, floor + Math.tan(Math.PI / 60) * 0.02, -0.5],
    [-0.25, floor, -0.5],
  ].map(([x, y, z]) => new THREE.Vector3(x * sx, y, z * sz));
}
export function buildRampTurnLab(
  world: RAPIER.World,
  player: PlayerId,
): RAPIER.Collider {
  return buildCurvedTrack(world, rampTurnPoints(player), 0.05, 0.08);
}
