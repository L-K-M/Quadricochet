/** Investigate sealing the narrow inaccessible trench; not installed. */
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { physicalOverlap } from "../tests/helpers/physical-overlap";
import { sweptCuboids } from "../tests/helpers/swept-cuboids";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { crownHeight } from "../src/table/crown";
import { drainCrossing } from "../src/physics/drains";

await RAPIER.init();
const game = new GameSimulation(null, 4, 144, 0, 4, true, true);
let clock = 0;
try {
  for (const player of [1, 2, 3, 4] as const) {
    if (process.env.SEAL_ONLY && Number(process.env.SEAL_ONLY) !== player)
      continue;
    const f = cornerFrame(player),
      side = player === 1 || player === 3 ? 1 : -1;
    const x = new THREE.Vector3().copy(f.inward),
      y = new THREE.Vector3().copy(f.normal),
      z = new THREE.Vector3().crossVectors(x, y);
    const q = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    const sloped = process.env.SEAL_SLOPE === "1";
    const sealRotation = sloped
      ? q
          .clone()
          .multiply(
            new THREE.Quaternion().setFromAxisAngle(
              new THREE.Vector3(0, 0, 1),
              -0.5,
            ),
          )
      : q;
    const p = cornerPoint(f, 0.105, side * 0.37, 0.015);
    const seal = game.world.createCollider(
      RAPIER.ColliderDesc.cuboid(sloped ? 0.055 : 0.065, 0.035, 0.07)
        .setTranslation(p.x, p.y, p.z)
        .setRotation(sealRotation),
    );
    const noSeal = process.env.SEAL_NONE === "1";
    if (noSeal) game.world.removeCollider(seal, true);
    const lane = game.lanes[player - 1],
      feed = game.feeds[player - 1],
      tray = game.serviceTrays[player - 1];
    if (process.env.SEAL_NO_HOOD === "1")
      game.world.removeCollider(feed.fixed[2], true);
    const all = [
      ...lane.colliders.map((collider, i) => ({ name: `lane-${i}`, collider })),
      ...feed.fixed.map((collider, i) => ({ name: `feed-${i}`, collider })),
      ...tray.fixed.map((collider, i) => ({ name: `tray-${i}`, collider })),
      ...game.barriers.map((collider, i) => ({
        name: `barrier-${i}`,
        collider,
      })),
      ...game.kickers.flatMap((kicker, i) =>
        kicker.collider
          ? [{ name: `kicker-${i}`, collider: kicker.collider }]
          : [],
      ),
      ...game.serviceChutes.flatMap((chute, i) =>
        [...chute.passage.tunnel, ...chute.fixed].map((collider, j) => ({
          name: `chute-${i}-${j}`,
          collider,
        })),
      ),
      ...game.serviceEnclosures.flatMap((enclosure, i) =>
        enclosure.colliders.map((collider, j) => ({
          name: `enclosure-${i}-${j}`,
          collider,
        })),
      ),
      ...game.serviceOverflows.flatMap((overflow, i) =>
        overflow.fixed.map((collider, j) => ({
          name: `overflow-${i}-${j}`,
          collider,
        })),
      ),
      { name: "plunger", collider: lane.plunger.body.collider(0) },
    ];
    const overlaps = noSeal
      ? []
      : all
          .filter(
            ({ collider }) =>
              collider.isValid() && physicalOverlap(seal, collider),
          )
          .map(({ name }) => name);
    if (process.env.SEAL_SCAN === "1") {
      let invalid = 0,
        tested = 0;
      const stalled: object[] = [];
      const testedPoints: object[] = [];
      for (const u of [0.16, 0.18, 0.2, 0.24, 0.3, 0.35])
        for (const s of [0.295, 0.31, 0.325, 0.34, 0.36, 0.38]) {
          const position = cornerPoint(f, u, side * s, 0.09);
          if (
            Math.abs(position.x) > 1.2 - 0.0135 ||
            Math.abs(position.z) > 0.675 - 0.0135
          ) {
            invalid++;
            continue;
          }
          position.y = Math.max(
            position.y,
            crownHeight(position.x, position.z) + 0.014,
          );
          const ball = spawnSteelBall(game.world, position);
          let occupied = false;
          game.world.forEachCollider((part) => {
            if (
              part.handle !== ball.collider.handle &&
              part.handle !== game.crownCollider.handle &&
              !part.isSensor() &&
              part.isValid() &&
              physicalOverlap(ball.collider, part)
            )
              occupied = true;
          });
          if (occupied) {
            invalid++;
            game.world.removeRigidBody(ball.body);
            continue;
          }
          tested++;
          testedPoints.push({ u, s });
          let drained = false,
            escaped = false;
          for (let step = 0; step < 960 * 10; step++) {
            const before = ball.body.translation();
            game.world.step();
            for (const kicker of game.kickers)
              kicker.step(game.world, Math.floor(clock / 4), [
                {
                  id: `seal-scout-${player}`,
                  body: ball.body,
                  collider: ball.collider,
                },
              ]);
            clock++;
            const now = ball.body.translation();
            drained ||= ([1, 2, 3, 4] as const).some(
              (seat) => drainCrossing(before, now, seat) !== null,
            );
            const d = new THREE.Vector3(
              now.x - f.origin.x,
              now.y - f.origin.y,
              now.z - f.origin.z,
            );
            escaped ||= d.dot(x) > 0.3;
          }
          if (!drained && !escaped)
            stalled.push({
              u,
              s,
              at: ball.body.translation(),
              velocity: ball.body.linvel(),
            });
          game.world.removeRigidBody(ball.body);
        }
      console.log(
        JSON.stringify({
          player,
          tested,
          invalid,
          testedPoints,
          stalledCount: stalled.length,
          stalledExamples: stalled.slice(0, 3),
        }),
      );
    }
    if (noSeal) continue;
    lane.plunger.charge(0.65);
    lane.plunger.step();
    game.world.step();
    const ball = spawnSteelBall(game.world, lane.ballPosition());
    const startingOverlap = physicalOverlap(seal, ball.collider);
    lane.plunger.release();
    lane.flap.requestOpen(true);
    let maxU = -Infinity;
    for (let step = 0; step < 960 * 3; step++) {
      lane.plunger.step();
      const at = ball.body.translation(),
        v = ball.body.linvel(),
        dt = game.world.timestep;
      lane.flap.step(dt, [
        {
          from: at,
          to: { x: at.x + v.x * dt, y: at.y + v.y * dt, z: at.z + v.z * dt },
          radius: 0.0135,
        },
      ]);
      game.world.step();
      const now = ball.body.translation();
      maxU = Math.max(
        maxU,
        (now.x - f.origin.x) * f.inward.x +
          (now.y - f.origin.y) * f.inward.y +
          (now.z - f.origin.z) * f.inward.z,
      );
    }
    game.world.removeRigidBody(ball.body);
    const moving = [
      feed.gate.collider,
      feed.pusher.collider,
      tray.gate.collider,
      tray.entryGate.collider,
      tray.stop.collider,
      tray.pusher.collider,
    ];
    feed.gate.requestOpen(true);
    tray.gate.requestOpen(true);
    tray.entryGate.requestOpen(true);
    tray.stop.requestOpen(true);
    feed.pusher.stage();
    tray.pusher.stage();
    let feedDrove = false,
      trayDrove = false;
    const hits = new Set<number>();
    for (let i = 0; i < 3000; i++) {
      if (!feedDrove && feed.pusher.phase === "staged") {
        feed.pusher.drive();
        feedDrove = true;
      }
      if (!trayDrove && tray.pusher.phase === "staged") {
        tray.pusher.drive();
        trayDrove = true;
      }
      const prev = moving.map((part) => part.translation());
      feed.gate.step(game.world.timestep, []);
      tray.gate.step(game.world.timestep, []);
      tray.entryGate.step(game.world.timestep, []);
      tray.stop.step(game.world.timestep, []);
      feed.pusher.step(game.world.timestep, []);
      tray.pusher.step(game.world.timestep, []);
      game.world.step();
      moving.forEach((part, index) => {
        const now = part.translation(),
          before = prev[index];
        if (
          sweptCuboids(part, seal, {
            x: before.x - now.x,
            y: before.y - now.y,
            z: before.z - now.z,
          }) !== null
        )
          hits.add(index);
      });
      if (
        feedDrove &&
        trayDrove &&
        feed.pusher.phase === "parked" &&
        tray.pusher.phase === "parked"
      )
        break;
    }
    console.log(
      JSON.stringify({
        player,
        overlaps,
        startingOverlap,
        maxLaunchU: maxU,
        actuatorHits: [...hits],
        feedDrove,
        trayDrove,
      }),
    );
    game.world.removeCollider(seal, true);
  }
} finally {
  game.dispose();
}
