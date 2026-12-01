import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { buildCurvedTrack } from "./curved-track";
import { CENTERED_OUTLET, centeredOutletZ } from "./crossfire-centered-layout";

/** Unpackaged physical outlet toward one receiving corner. */
export function buildCrossfireExitLab(
  world: RAPIER.World,
  receiver: PlayerId,
  extended = false,
  options: { centering?: boolean } = {},
): RAPIER.Collider {
  if (extended && options.centering)
    throw new RangeError("The centered outlet has no validated extension");
  const sx = receiver === 1 || receiver === 4 ? -1 : 1;
  const sz = receiver <= 2 ? -1 : 1;
  const rawPoints = [
    [0.3, 0.19, 0.34],
    [0.33, 0.184, 0.37],
    [0.36, 0.178, 0.34],
    [0.38, 0.17, 0.25],
    [0.4, 0.164, 0.16],
    [0.43, 0.155, 0.11],
    [0.47, 0.144, 0.13894],
    [
      CENTERED_OUTLET.mouthX,
      0.13,
      options.centering ? centeredOutletZ(CENTERED_OUTLET.mouthX) : 0.178,
    ],
  ];
  if (extended)
    rawPoints.push(
      [0.56, 0.124, 0.15],
      [0.6, 0.118, 0.14],
      [0.64, 0.112, 0.15],
      [0.67, 0.102, 0.18],
    );
  const points = rawPoints.map(
    ([x, y, z]) => new THREE.Vector3(sx * x, y, sz * z),
  );
  return buildCurvedTrack(world, points, 0.05, 0.04, 0, 0.05, 1, 1, (p) => {
    const distance = Math.abs(Math.abs(p.x) - 0.51);
    return 0.0405 + Math.min(1, distance / 0.04) * 0.0095;
  });
}
