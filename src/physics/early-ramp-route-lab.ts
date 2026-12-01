import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { PlanarFrame } from "./planar-frame";
import { attachCurvedTrackCover, buildCurvedTrack } from "./curved-track";

const FORK_SLOPE = Math.PI / 60;
/** Local station of the reversed fork's floor start, just past its rear stop. */
const FORK_ENTRANCE_X = -0.45;
const APPROACH_LENGTH = 0.5;

function reversedForkFrame(player: PlayerId): PlanarFrame {
  const sx = player === 1 || player === 4 ? 1 : -1;
  const sz = player <= 2 ? 1 : -1;
  return new PlanarFrame(
    { x: sx * -0.7, y: 0.25, z: sz * -0.5 },
    sx > 0 ? Math.PI : 0,
  );
}

/**
 * Uninstalled continuous ingress candidate.
 *
 * A straight, slightly descending trough aligned with the reversed fork's
 * forward axis. It enters through the rear stop on the pocket centreline, so
 * the ball does not have to climb a winding crest or shed lateral speed before
 * staging.
 */
export function earlyRampRoutePoints(player: PlayerId): THREE.Vector3[] {
  if (![1, 2, 3, 4].includes(player))
    throw new RangeError("Invalid ramp route corner");
  const frame = reversedForkFrame(player);
  const drop = Math.tan(FORK_SLOPE);
  const endY = drop * -FORK_ENTRANCE_X;
  const direction = new THREE.Vector3(
    Math.cos(FORK_SLOPE),
    -Math.sin(FORK_SLOPE),
    0,
  );
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const distance = (1 - i / 8) * APPROACH_LENGTH;
    const world = frame.toWorld(
      new THREE.Vector3(
        FORK_ENTRANCE_X - direction.x * distance,
        endY - direction.y * distance,
        0,
      ),
    );
    points.push(new THREE.Vector3(world.x, world.y, world.z));
  }
  return points;
}

export function buildEarlyRampRouteLab(
  world: RAPIER.World,
  player: PlayerId,
): RAPIER.Collider {
  const frame = reversedForkFrame(player);
  // The welded internal edges keep a fast ball moving parallel to the trough
  // from being struck by a ghost edge inside the contact prediction distance.
  const track = buildCurvedTrack(
    world,
    earlyRampRoutePoints(player),
    0.06,
    0.08,
    0,
    0.06,
    1,
    1,
    undefined,
    0.065,
    80,
    true,
  );
  // A thin plate bridges the approach onto the pocket floor and buries the
  // compact fork's exposed front-top convex-hull edge, which would otherwise
  // act on a fast ball inside the contact prediction distance.
  const mid = FORK_ENTRANCE_X + 0.0675;
  const center = frame.toWorld({
    x: mid,
    y: -Math.tan(FORK_SLOPE) * mid,
    z: 0,
  });
  const plate = world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.0825, 0.0008, 0.03)
      .setTranslation(center.x, center.y, center.z)
      .setRotation(
        frame.rotationToWorld({
          x: 0,
          y: 0,
          z: -Math.sin(FORK_SLOPE / 2),
          w: Math.cos(FORK_SLOPE / 2),
        }),
      )
      .setFriction(0.02)
      .setRestitution(0),
  );
  attachCurvedTrackCover(track, plate);
  return track;
}
