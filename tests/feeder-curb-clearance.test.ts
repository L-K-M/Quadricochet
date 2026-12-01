import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame } from "../src/table/corners";
import { physicalOverlap } from "./helpers/physical-overlap";
import { sweptCuboids } from "./helpers/swept-cuboids";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([1, 2, 3, 4] as const)(
  "keeps the constructed curb clear of feeder and service actuator travel at seat %s",
  (seat) => {
    const game = new GameSimulation(null, 4, 144, 0, 2, true, false, true);
    try {
      for (const ball of game.getBallBodies())
        game.world.removeRigidBody(ball.body);
      const feed = game.feeds[seat - 1],
        tray = game.serviceTrays[seat - 1];
      const curb = feed.fixed[4];
      expect(curb).toBeDefined();
      game.world.forEachCollider((part) => {
        if (
          part.handle !== curb.handle &&
          !part.isSensor() &&
          (!part.parent() || part.parent()!.isFixed())
        )
          expect(physicalOverlap(curb, part)).toBe(false);
      });
      const moving = [
        feed.gate.collider,
        feed.pusher.collider,
        tray.gate.collider,
        tray.entryGate.collider,
        tray.stop.collider,
        tray.pusher.collider,
      ];
      const frame = cornerFrame(seat);
      const n = new THREE.Vector3().copy(frame.normal);
      const origin = new THREE.Vector3().copy(frame.origin);
      const centerHeight = (p: { x: number; y: number; z: number }) =>
        new THREE.Vector3().copy(p).sub(origin).dot(n);
      const projectedRadius = (collider: RAPIER.Collider) => {
        const q = collider.rotation(),
          half = collider.halfExtents()!;
        const rotation = new THREE.Quaternion(q.x, q.y, q.z, q.w);
        return [
          new THREE.Vector3(1, 0, 0),
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(0, 0, 1),
        ].reduce(
          (sum, axis, i) =>
            sum +
            Math.abs(axis.applyQuaternion(rotation).dot(n)) *
              [half.x, half.y, half.z][i],
          0,
        );
      };
      const top = centerHeight(curb.translation()) + projectedRadius(curb);
      const pusher = feed.pusher.replayState();
      // All legal alignments lie in this horizontal disk. Staging, drive and
      // withdrawal interpolate these endpoints; the worst projected alignment
      // is the radius times the horizontal projection of the corner normal.
      const worstShift = 0.012 * Math.hypot(n.x, n.z);
      for (const pose of [pusher.parked, pusher.staged, pusher.driven])
        expect(
          centerHeight(pose) -
            projectedRadius(feed.pusher.collider) -
            worstShift -
            top,
        ).toBeGreaterThan(0.00025);
      feed.gate.requestOpen(true);
      tray.gate.requestOpen(true);
      tray.entryGate.requestOpen(true);
      tray.stop.requestOpen(true);
      feed.pusher.stage();
      tray.pusher.stage();
      let feedDrove = false,
        trayDrove = false;
      for (let i = 0; i < 3000; i++) {
        if (!feedDrove && feed.pusher.phase === "staged") {
          feed.pusher.drive();
          feedDrove = true;
        }
        if (!trayDrove && tray.pusher.phase === "staged") {
          tray.pusher.drive();
          trayDrove = true;
        }
        const previous = moving.map((part) => part.translation());
        feed.gate.step(game.world.timestep, []);
        tray.gate.step(game.world.timestep, []);
        tray.entryGate.step(game.world.timestep, []);
        tray.stop.step(game.world.timestep, []);
        feed.pusher.step(game.world.timestep, []);
        tray.pusher.step(game.world.timestep, []);
        game.world.step();
        moving.forEach((part, index) => {
          const current = part.translation(),
            before = previous[index];
          expect(
            sweptCuboids(part, curb, {
              x: before.x - current.x,
              y: before.y - current.y,
              z: before.z - current.z,
            }),
          ).toBeNull();
        });
        if (
          feedDrove &&
          trayDrove &&
          feed.pusher.phase === "parked" &&
          tray.pusher.phase === "parked"
        )
          break;
      }
      expect(feedDrove && trayDrove).toBe(true);
      expect(feed.pusher.phase).toBe("parked");
      expect(tray.pusher.phase).toBe("parked");
      for (const gate of [feed.gate, tray.gate, tray.entryGate, tray.stop])
        expect(gate.openness).toBeGreaterThan(0.999);
    } finally {
      game.dispose();
    }
  },
  30000,
);
