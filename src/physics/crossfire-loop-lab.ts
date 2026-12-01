import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { buildCurvedTrack } from "./curved-track";

/** Unaccepted outlet candidate: the reflected routes intersect each other. */
export function crossfireLoopPoints(player: PlayerId): THREE.Vector3[] {
  const sx = player === 1 || player === 4 ? -1 : 1;
  const sz = player <= 2 ? -1 : 1;
  return [
    [0.3, 0.19, 0.34],
    [0.33, 0.184, 0.37],
    [0.36, 0.178, 0.34],
    [0.38, 0.17, 0.25],
    [0.4, 0.164, 0.16],
    [0.43, 0.158, 0.11],
    [0.46, 0.153, 0.05],
    [0.5, 0.15, -0.035],
    [0.55, 0.147, -0.035],
    [0.59, 0.145, 0.01],
    [0.628, 0.115, 0.056],
  ].map(([x, y, z]) => new THREE.Vector3(sx * x, y, sz * z));
}

export function buildCrossfireLoopLab(
  world: RAPIER.World,
  player: PlayerId,
): RAPIER.Collider {
  return buildCurvedTrack(world, crossfireLoopPoints(player), 0.05, 0.04);
}
