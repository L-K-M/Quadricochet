import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import {
  buildCurvedTrack,
  curvedTrackCover,
} from "../src/physics/curved-track";
import { cornerFrame, cornerPoint } from "../src/table/corners";

// First static intersection probe for a proposed overflow-to-primary route.
// An overlap with an intended seam still needs physical ball and traffic proof.
await RAPIER.init();
const game = new GameSimulation(null, 4, 144, 0, 4, true);
try {
  const startU = Number(process.env.OVERFLOW_U ?? 0.39);
  const startS = Number(process.env.OVERFLOW_S ?? 0.39);
  const startHeight = Number(process.env.OVERFLOW_H ?? 0.0235);
  if (![startU, startS, startHeight].every(Number.isFinite))
    throw new RangeError("Invalid overflow position");
  const existing: RAPIER.Collider[] = [];
  game.world.forEachCollider((collider) => existing.push(collider));
  const names = new Map<number, string>();
  for (const [index, lane] of game.lanes.entries())
    for (const [part, collider] of lane.colliders.entries())
      names.set(collider.handle, `lane-${index + 1}-${part}`);
  for (const [index, feed] of game.feeds.entries())
    for (const [part, collider] of feed.fixed.entries())
      names.set(collider.handle, `feed-${index + 1}-${part}`);
  for (const [index, tray] of game.serviceTrays.entries())
    for (const [part, collider] of tray.fixed.entries())
      names.set(collider.handle, `service-${index + 1}-${part}`);
  for (const [index, tray] of game.serviceTrays.entries()) {
    names.set(tray.roof.handle, `service-${index + 1}-roof`);
    names.set(tray.gate.collider.handle, `service-${index + 1}-gate`);
    names.set(tray.entryGate.collider.handle, `service-${index + 1}-entry`);
    names.set(tray.stop.collider.handle, `service-${index + 1}-stop`);
    names.set(tray.pusher.collider.handle, `service-${index + 1}-pusher`);
  }
  const results: object[] = [];
  const tracks: RAPIER.Collider[] = [];
  for (const seat of [1, 2, 3, 4] as const) {
    const frame = cornerFrame(seat),
      side = seat === 1 || seat === 3 ? 1 : -1;
    const direct = [0, 1 / 3, 2 / 3, 1].map((t) => [
      startU + (0.285 - startU) * t,
      startS + (0.35 - startS) * t,
      startHeight + (0.0235 - startHeight) * t - 0.0135,
    ]);
    const aroundShield = [
      [startU, startS, startHeight - 0.0135],
      [0.26, 0.43, 0.195],
      [0.3, 0.43, 0.16],
      [0.33, 0.42, 0.12],
      [0.34, 0.39, 0.08],
      [0.325, 0.36, 0.04],
      [0.285, 0.35, 0.01],
    ];
    const innerRoute = [
      [startU, startS, startHeight - 0.0135],
      [0.21, 0.39, 0.19],
      [0.19, 0.34, 0.16],
      [0.2, 0.3, 0.13],
      [0.24, 0.29, 0.1],
      [0.28, 0.3, 0.07],
      [0.32, 0.32, 0.04],
      [0.3, 0.35, 0.015],
      [0.285, 0.35, 0.01],
    ];
    const innerHighRoute = [
      [startU, startS, startHeight - 0.0135],
      [0.34, 0.32, 0.21],
      [0.36, 0.32, 0.19],
      [0.37, 0.33, 0.15],
      [0.36, 0.35, 0.11],
      [0.33, 0.35, 0.075],
      [0.3, 0.35, 0.04],
      [0.285, 0.35, 0.01],
    ];
    const turningRoute = [
      [startU, startS, startHeight - 0.0135],
      [0.34, 0.32, 0.205],
      [0.38, 0.29, 0.18],
      [0.38, 0.25, 0.15],
      [0.34, 0.23, 0.12],
      [0.29, 0.25, 0.09],
      [0.27, 0.3, 0.05],
      [0.285, 0.35, 0.01],
    ];
    const landingRoute = [
      [startU, startS, startHeight - 0.0135],
      [0.34, 0.32, 0.209],
      [0.37, 0.29, 0.207],
      [0.37, 0.25, 0.205],
      [0.34, 0.235, 0.203],
      [0.3, 0.25, 0.201],
      [0.29, 0.28, 0.199],
      [0.3, 0.32, 0.197],
      [0.3, 0.35, 0.195],
    ];
    const raw =
      process.env.OVERFLOW_ROUTE === "outer"
        ? aroundShield
        : process.env.OVERFLOW_ROUTE === "inner"
          ? innerRoute
          : process.env.OVERFLOW_ROUTE === "inner-high"
            ? innerHighRoute
            : process.env.OVERFLOW_ROUTE === "turn"
              ? turningRoute
              : process.env.OVERFLOW_ROUTE === "landing"
                ? landingRoute
                : direct;
    const points = raw.map(([u, s, h]) => cornerPoint(frame, u, side * s, h));
    const track = buildCurvedTrack(game.world, points, 0.05, 0.07, 1);
    const cover = curvedTrackCover(track)!;
    const hits: object[] = [];
    for (const [part, collider] of [
      ["floor-walls", track],
      ["cover", cover],
    ] as const)
      for (const other of [...existing, ...tracks])
        if (
          !other.isSensor() &&
          collider.intersectsShape(
            other.shape,
            other.translation(),
            other.rotation(),
          )
        )
          hits.push({
            part,
            name: names.get(other.handle) ?? "other",
            at: other.translation(),
            shape: other.shape.type,
            contact: collider.contactCollider(other, 0.001),
          });
    tracks.push(track, cover);
    results.push({ seat, hits });
  }
  process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
} finally {
  game.dispose();
}
