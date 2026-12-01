import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { buildCurvedTrack } from "./curved-track";

/** Unpackaged return-route geometry experiment; not installed in the game. */
export function buildReturnLab(
  world: RAPIER.World,
  player: PlayerId,
): RAPIER.Collider {
  const sx = player === 1 || player === 4 ? -1 : 1;
  const sz = player <= 2 ? -1 : 1;
  const points = [
    [0.45, 0.26 - Math.tan(Math.PI / 60) * 0.25, 0.38],
    [0.37, 0.245, 0.39],
    [0.32, 0.23, 0.46],
    [0.36, 0.21, 0.54],
    [0.47, 0.17, 0.55],
    [0.58, 0.13, 0.56],
    [0.7, 0.1, 0.52],
  ].map(([x, y, z]) => new THREE.Vector3(sx * x, y, sz * z));
  return buildCurvedTrack(world, points, 0.05, 0.08, 0.8, 0.054);
}
