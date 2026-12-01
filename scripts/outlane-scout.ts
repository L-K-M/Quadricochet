/** Disposable outlane experiment; never installed in the game. */
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import { bakeDrainMesh } from "../src/table/drain-mesh";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";
import type { PlayerId } from "../src/core/scoring";
import { physicalOverlap } from "../tests/helpers/physical-overlap";
import { outlaneWitness } from "../tests/helpers/outlane-witness-lab";
import { sweptCuboids } from "../tests/helpers/swept-cuboids";
import { installOutlaneLab } from "../src/physics/outlane-lab";
import {
  createReturnVisibility,
  hiddenBelowPlayfield,
} from "../src/physics/return-visibility";

type P = { x: number; y: number; z: number };
const players = [1, 2, 3, 4] as const;
const frames = players.map(cornerFrame);
function local(p: P, player: PlayerId) {
  const f = frames[player - 1],
    x = p.x - f.origin.x,
    z = p.z - f.origin.z;
  const det = f.inward.x * f.right.z - f.inward.z * f.right.x;
  return {
    u: (x * f.right.z - z * f.right.x) / det,
    s:
      ((f.inward.x * z - f.inward.z * x) / det) *
      (player === 1 || player === 3 ? 1 : -1),
  };
}
await RAPIER.init();
const mesh = bakeDrainMesh({ experimentalOutlane: true }),
  candidateHidden = createReturnVisibility(mesh),
  service = process.env.OUTLANE_SERVICE === "1",
  game = new GameSimulation(null, 4, 144, 0, 4, service, service);
try {
  const troughs: RAPIER.Collider[][] = [];
  game.world.removeCollider(game.crownCollider, true);
  game.world.createCollider(
    RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices)
      .setFriction(PLAYFIELD_FRICTION)
      .setRestitution(PLAYFIELD_RESTITUTION)
      .setCollisionGroups(0x00040001),
  );
  players.forEach((player) => {
    const { trough } = installOutlaneLab(
      game.world,
      player,
      game.sumps.slice((player - 1) * 5, player * 5),
    );
    troughs.push(trough);
    const obstructions = [
      ...game.lanes[player - 1].colliders.map((collider, i) => ({
        name: `lane-${i}`,
        collider,
      })),
      ...game.feeds[player - 1].fixed.map((collider, i) => ({
        name: `feed-${i}`,
        collider,
      })),
      ...game.barriers.map((collider, i) => ({
        name: `barrier-${i}`,
        collider,
      })),
      ...(game.serviceTrays[player - 1]?.fixed ?? []).map((collider, i) => ({
        name: `service-fixed-${i}`,
        collider,
      })),
      ...(game.serviceTrays[player - 1]
        ? [
            game.serviceTrays[player - 1].roof,
            game.serviceTrays[player - 1].gate.collider,
            game.serviceTrays[player - 1].entryGate.collider,
            game.serviceTrays[player - 1].stop.collider,
            game.serviceTrays[player - 1].pusher.collider,
          ].map((collider, i) => ({ name: `service-moving-${i}`, collider }))
        : []),
    ];
    console.log(
      JSON.stringify({
        player,
        overlaps: trough.flatMap((part, i) =>
          obstructions
            .filter(
              ({ collider }) =>
                collider.isValid() && physicalOverlap(part, collider),
            )
            .map(({ name }) => ({ part: i, name })),
        ),
      }),
    );
  });
  let validSamples = 0,
    failedSamples = 0,
    invalidStarts = 0;
  for (const rate of process.env.OUTLANE_PAIRS === "1" ? [] : [480, 960]) {
    game.world.timestep = 1 / rate;
    for (const u of [0.07, 0.12, 0.14])
      for (const s of [0.315, 0.325, 0.329, 0.34])
        for (const [vu, vs] of [
          [0, 0],
          [-0.2, 0],
          [0.2, 0],
          [0, -0.2],
          [0, 0.2],
        ]) {
          const balls = players
            .map((player) => {
              const side = player === 1 || player === 3 ? 1 : -1;
              const f = frames[player - 1],
                p = cornerPoint(f, u, side * s);
              p.y = crownHeight(p.x, p.z) + 0.014;
              if (
                Math.abs(p.x) > 1.2 - 0.0135 ||
                Math.abs(p.z) > 0.675 - 0.0135
              )
                return null; // Starting inside cabinet glass is not a legal ball position.
              const ball = spawnSteelBall(game.world, p);
              ball.body.setLinvel(
                {
                  x: vu * f.inward.x + vs * side * f.right.x,
                  y: vu * f.inward.y + vs * side * f.right.y,
                  z: vu * f.inward.z + vs * side * f.right.z,
                },
                true,
              );
              return { player, ...ball, minY: Infinity, crossings: 0 };
            })
            .filter((ball) => ball !== null);
          for (let step = 0; step < rate * 8; step++) {
            const previous = balls.map((ball) => ball.body.translation());
            game.world.step();
            for (const [i, b] of balls.entries()) {
              b.minY = Math.min(b.minY, b.body.translation().y);
              if (
                outlaneWitness(previous[i], b.body.translation(), b.player) !==
                null
              )
                b.crossings++;
            }
          }
          const outcomes = balls.map((b) => ({
            player: b.player,
            local: local(b.body.translation(), b.player),
            y: b.body.translation().y,
            minY: b.minY,
            crossings: b.crossings,
            hidden: candidateHidden(b.body),
            frozenHidden: hiddenBelowPlayfield(b.body),
          }));
          const failures = outcomes.filter(
            (b) =>
              b.local.s > 0.18 ||
              b.y > -0.06 ||
              b.minY < -0.3 ||
              b.crossings !== 1,
          );
          validSamples += outcomes.length;
          failedSamples += failures.length;
          invalidStarts += 4 - outcomes.length;
          if (failures.length || balls.length !== 4)
            console.log(
              JSON.stringify({
                rate,
                u,
                s,
                vu,
                vs,
                invalidStarts: 4 - balls.length,
                failures,
              }),
            );
          for (const b of balls) game.world.removeRigidBody(b.body);
        }
  }
  console.log(
    JSON.stringify({
      validSamples,
      failedSamples,
      invalidStarts,
      note: "Laboratory sampling only; not a release gate.",
    }),
  );
  if (process.env.OUTLANE_PAIRS === "1") {
    for (const rate of [480, 960]) {
      game.world.timestep = 1 / rate;
      const balls = players.flatMap((player) =>
        [0.08, 0.15].map((u) => {
          const side = player === 1 || player === 3 ? 1 : -1,
            f = frames[player - 1];
          const p = cornerPoint(f, u, side * 0.325);
          p.y = crownHeight(p.x, p.z) + 0.014;
          return { player, u, crossings: 0, ...spawnSteelBall(game.world, p) };
        }),
      );
      for (let step = 0; step < rate * 12; step++) {
        const previous = balls.map((ball) => ball.body.translation());
        game.world.step();
        for (const [i, ball] of balls.entries())
          if (
            outlaneWitness(
              previous[i],
              ball.body.translation(),
              ball.player,
            ) !== null
          )
            ball.crossings++;
      }
      console.log(
        JSON.stringify({
          rate,
          pairOutcomes: balls.map((ball) => ({
            player: ball.player,
            u: ball.u,
            crossings: ball.crossings,
            local: local(ball.body.translation(), ball.player),
            y: ball.body.translation().y,
            hidden: candidateHidden(ball.body),
            frozenHidden: hiddenBelowPlayfield(ball.body),
          })),
        }),
      );
      for (const ball of balls) game.world.removeRigidBody(ball.body);
    }
  }
  if (service) {
    // Check every increment of the existing feed/tray actuators against the
    // candidate trough. This samples the assembled default alignment only.
    for (const player of players) {
      const feed = game.feeds[player - 1],
        tray = game.serviceTrays[player - 1];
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
      const hits = new Set<string>();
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
          const after = part.translation(),
            before = previous[index];
          troughs[player - 1].forEach((candidate, partIndex) => {
            if (
              sweptCuboids(part, candidate, {
                x: before.x - after.x,
                y: before.y - after.y,
                z: before.z - after.z,
              }) !== null
            )
              hits.add(`${index}:${partIndex}`);
          });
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
          actuatorHits: [...hits],
          feedDrove,
          trayDrove,
          feedPhase: feed.pusher.phase,
          trayPhase: tray.pusher.phase,
          gatePositions: [feed.gate, tray.gate, tray.entryGate, tray.stop].map(
            (gate) => gate.openness,
          ),
        }),
      );
    }
  }
} finally {
  game.dispose();
}
