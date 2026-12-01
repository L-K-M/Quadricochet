import RAPIER from "@dimforge/rapier3d-compat";
import { cornerFrame, cornerPoint } from "../table/corners";
import { buildCurvedTrack, curvedTrackCover } from "./curved-track";
import type { ServiceOverflowLab } from "./service-overflow-lab";

/** Candidate high return loop. It ends above a closed primary-tray roof. */
export function buildServiceOverflowTrackLab(pocket: ServiceOverflowLab): {
  track: RAPIER.Collider;
  roof: RAPIER.Collider;
  points: { x: number; y: number; z: number }[];
} {
  const { u, s, h } = pocket.layout;
  if (
    Math.abs(u - 0.3) > 1e-8 ||
    Math.abs(s - 0.32) > 1e-8 ||
    Math.abs(h - 0.2235) > 1e-8
  )
    throw new Error("Overflow loop requires the high inner laboratory layout");
  const frame = cornerFrame(pocket.tray.player);
  const side = pocket.tray.player === 1 || pocket.tray.player === 3 ? 1 : -1;
  const points = [
    [0.328, 0.32, 0.21],
    [0.35, 0.32, 0.209],
    [0.37, 0.29, 0.207],
    [0.37, 0.25, 0.205],
    [0.34, 0.235, 0.203],
    [0.3, 0.25, 0.201],
    [0.29, 0.28, 0.199],
    [0.3, 0.32, 0.197],
    [0.3, 0.35, 0.195],
  ].map(([pointU, pointS, pointH]) =>
    cornerPoint(frame, pointU, side * pointS, pointH),
  );
  const track = buildCurvedTrack(pocket.tray.world, points, 0.05, 0.07, 1);
  return { track, roof: curvedTrackCover(track)!, points };
}
