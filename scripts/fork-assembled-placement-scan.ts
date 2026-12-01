import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildRampApproach } from "../src/physics/ramp-approach";
import { COMPACT_FORK, ForkLab } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import { buildReturnLab } from "../src/physics/return-lab";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";

// Static assembled placement search only. It does not validate baseline
// intersections, intentional connections, actuator sweeps, ball clearance,
// underpass margin, or shot energy. Zero intersections is not route approval.
await RAPIER.init();
const game = new GameSimulation(null, 4, 144);
try {
  const world = game.world;
  new CrossoverLab(world, { continuousInlets: true });
  for (const player of [1, 2, 3, 4] as const) {
    buildRampApproach(world, player);
    buildReturnLab(world, player);
    buildCrossfireExitLab(world, player);
  }
  // Keep the baseline ball poses fixed between candidates. This is a static
  // hardware scout, not a dynamic traffic simulation.
  world.forEachRigidBody((body) => {
    if (body.isDynamic()) body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
  });
  const existing: RAPIER.Collider[] = [];
  world.forEachCollider((collider) => existing.push(collider));
  const existingColliders = new Set(
    existing.map((collider) => collider.handle),
  );
  const existingBodies = new Set<number>();
  world.forEachRigidBody((body) => existingBodies.add(body.handle));
  const candidates: {
    x: number;
    z: number;
    yaw: number;
    mouth: object;
    turn: number;
    distance: number;
    sampledSynchronizedExternalGateOpeningClear: boolean;
    sampledSynchronizedOwnGateOpeningClear: boolean;
  }[] = [];
  let tested = 0;
  for (let xi = 0; xi <= 8; xi++)
    for (let zi = 0; zi <= 4; zi++)
      for (let ai = 0; ai < 12; ai++) {
        const x = -1 + xi * 0.075,
          z = -0.55 + zi * 0.075,
          yaw = (ai * Math.PI) / 6;
        const frames = [
          new PlanarFrame({ x, y: 0.25, z }, yaw),
          new PlanarFrame({ x: -x, y: 0.25, z }, Math.PI - yaw),
          new PlanarFrame({ x: -x, y: 0.25, z: -z }, yaw - Math.PI),
          new PlanarFrame({ x, y: 0.25, z: -z }, -yaw),
        ];
        const added: RAPIER.Collider[] = [];
        const groups: RAPIER.Collider[][] = [];
        const forks: ForkLab[] = [];
        let clear = true;
        tested++;
        try {
          for (const [index, frame] of frames.entries()) {
            const known = new Set([
              ...existingColliders,
              ...added.map((c) => c.handle),
            ]);
            forks.push(
              new ForkLab(
                world,
                Math.PI / 60,
                frame,
                COMPACT_FORK,
                index === 1 || index === 3,
              ),
            );
            const group: RAPIER.Collider[] = [];
            world.forEachCollider((c) => {
              if (!known.has(c.handle)) group.push(c);
            });
            const obstacles = [...existing, ...added];
            for (const collider of group) {
              if (
                obstacles.some((other) =>
                  collider.intersectsShape(
                    other.shape,
                    other.translation(),
                    other.rotation(),
                  ),
                )
              ) {
                clear = false;
                break;
              }
            }
            added.push(...group);
            groups.push(group);
            if (!clear) break;
          }
          if (clear) {
            // Exercise the four stops together, then sample every two
            // microsteps. This is not a continuous envelope proof and does
            // not cover the jaws, striker, divider, or connections.
            for (const fork of forks)
              for (const gate of [
                fork.rear,
                fork.staging,
                fork.upstream,
                fork.outlet,
              ])
                gate.requestOpen(true);
            let sampledSynchronizedExternalGateOpeningClear = true;
            let sampledSynchronizedOwnGateOpeningClear = true;
            for (let step = -1; step < 26 * game.microsteps; step++) {
              if (step >= 0) {
                for (const fork of forks)
                  for (const gate of [
                    fork.rear,
                    fork.staging,
                    fork.upstream,
                    fork.outlet,
                  ])
                    gate.step(world.timestep, []);
                world.step();
                if ((step + 1) % 2 !== 0) continue;
              }
              for (let i = 0; i < groups.length; i++)
                for (const own of [
                  forks[i].rear.collider,
                  forks[i].staging.collider,
                  forks[i].upstream.collider,
                  forks[i].outlet.collider,
                ]) {
                  if (
                    [
                      ...existing,
                      ...groups.filter((_, index) => index !== i).flat(),
                    ].some((other) =>
                      own.intersectsShape(
                        other.shape,
                        other.translation(),
                        other.rotation(),
                      ),
                    )
                  )
                    sampledSynchronizedExternalGateOpeningClear = false;
                  if (
                    groups[i].some(
                      (other) =>
                        own.handle !== other.handle &&
                        own.intersectsShape(
                          other.shape,
                          other.translation(),
                          other.rotation(),
                        ),
                    )
                  )
                    sampledSynchronizedOwnGateOpeningClear = false;
                }
              if (
                !sampledSynchronizedExternalGateOpeningClear &&
                !sampledSynchronizedOwnGateOpeningClear
              )
                break;
            }
            const mouth = frames[0].toWorld({
              x: -0.45,
              y: Math.tan(Math.PI / 60) * 0.45,
              z: 0,
            });
            const tangent = frames[0].vectorToWorld({ x: 1, y: 0, z: 0 });
            const dx = mouth.x + 0.482,
              dz = mouth.z + 0.292;
            const distance = Math.hypot(dx, dz);
            const cosine =
              distance > 1e-6
                ? (dx * tangent.x + dz * tangent.z) / distance
                : -1;
            candidates.push({
              x,
              z,
              yaw,
              mouth,
              turn: Math.acos(Math.max(-1, Math.min(1, cosine))),
              distance,
              sampledSynchronizedExternalGateOpeningClear,
              sampledSynchronizedOwnGateOpeningClear,
            });
          }
        } finally {
          const bodies: RAPIER.RigidBody[] = [];
          world.forEachRigidBody((body) => {
            if (!existingBodies.has(body.handle)) bodies.push(body);
          });
          for (const body of bodies) world.removeRigidBody(body);
          for (const collider of added)
            if (collider.isValid()) world.removeCollider(collider, true);
        }
      }
  candidates.sort((a, b) => a.turn - b.turn || a.distance - b.distance);
  process.stdout.write(
    JSON.stringify(
      {
        tested,
        staticPasses: candidates.length,
        synchronizedExternalOpeningPasses: candidates.filter(
          (candidate) => candidate.sampledSynchronizedExternalGateOpeningClear,
        ).length,
        synchronizedOwnOpeningPasses: candidates.filter(
          (candidate) => candidate.sampledSynchronizedOwnGateOpeningClear,
        ).length,
        candidates: candidates.slice(0, 20),
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  game.dispose();
}
