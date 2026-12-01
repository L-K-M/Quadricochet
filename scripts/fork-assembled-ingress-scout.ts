import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { COMPACT_FORK, ForkLab } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import {
  buildCurvedTrack,
  curvedTrackCover,
} from "../src/physics/curved-track";
import { crownHeight } from "../src/table/crown";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";

// Physical scout only: balls start inside the candidate trough, not on the
// playfield, and no feeder, exit route or moving-clearance proof is included.
// The fork uses the first candidate from fork-assembled-placement-scan.ts.
await RAPIER.init();
const results: object[] = [];
for (const player of [1, 2, 3, 4] as const)
  for (const speed of [3, 6, 10]) {
    const game = new GameSimulation(null, 4, 144);
    try {
      const world = game.world;
      const gameHandles = new Set<number>();
      world.forEachCollider((c) => gameHandles.add(c.handle));
      new CrossoverLab(world, { continuousInlets: true });
      const junctionHandles = new Set<number>();
      world.forEachCollider((c) => {
        if (!gameHandles.has(c.handle)) junctionHandles.add(c.handle);
      });
      const sx = player === 1 || player === 4 ? 1 : -1;
      const sz = player <= 2 ? 1 : -1;
      const forkHeight = Number(process.env.FORK_SHORT_FORK_Y ?? 0.25);
      if (!Number.isFinite(forkHeight) || forkHeight < 0.18 || forkHeight > 0.4)
        throw new RangeError("Invalid experimental fork height");
      const points = [
        [-0.482, crownHeight(-0.482, -0.292), -0.292],
        [-0.43, 0.13, -0.32],
        [-0.37, 0.17, -0.37],
        [-0.34, 0.21, -0.43],
        [-0.35, 0.245, -0.49],
        [-0.39, Number(process.env.FORK_SHORT_HEIGHT ?? 0.28), -0.515],
        [
          -0.46028856829700254,
          forkHeight + Math.tan(Math.PI / 60) * 0.45,
          -0.55,
        ],
      ].map(([x, y, z]) => new THREE.Vector3(sx * x, y, sz * z));
      const track = buildCurvedTrack(
        world,
        points,
        0.05,
        0.1,
        1,
        0.07,
        1,
        1,
        undefined,
        0.1,
      );
      const friction = Number(process.env.FORK_SHORT_FRICTION ?? 0.1);
      if (!Number.isFinite(friction) || friction < 0 || friction > 1)
        throw new RangeError("Invalid experimental track friction");
      track.setFriction(friction);
      curvedTrackCover(track)?.setFriction(friction);
      if (process.env.FORK_SHORT_PACKING && speed === 3) {
        const intersections: number[] = [];
        world.forEachCollider((other) => {
          if (!junctionHandles.has(other.handle)) return;
          for (const surface of [track, curvedTrackCover(track)])
            if (
              surface?.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            ) {
              intersections.push(other.handle);
              break;
            }
        });
        process.stderr.write(
          JSON.stringify({
            player,
            junctionIntersections: intersections.length,
          }) + "\n",
        );
      }
      const frame = new PlanarFrame(
        { x: sx * -0.85, y: forkHeight, z: sz * -0.325 },
        player === 1
          ? (7 * Math.PI) / 6
          : player === 2
            ? -Math.PI / 6
            : player === 3
              ? Math.PI / 6
              : (-7 * Math.PI) / 6,
      );
      const fork = new ForkLab(
        world,
        Math.PI / 60,
        frame,
        COMPACT_FORK,
        player === 2 || player === 4,
      );
      fork.rear.requestOpen(true);
      for (let step = 0; step < 30 * game.microsteps; step++) {
        fork.rear.step(world.timestep, []);
        world.step();
      }
      const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
      const tangent = curve.getTangent(0.025).normalize();
      const normal = new THREE.Vector3(0, 1, 0)
        .addScaledVector(tangent, -tangent.y)
        .normalize();
      const start = curve.getPoint(0.025).addScaledVector(normal, 0.0136);
      const { body, collider } = spawnSteelBall(world, start);
      body.setLinvel(
        { x: tangent.x * speed, y: tangent.y * speed, z: tangent.z * speed },
        true,
      );
      let crossed = false,
        nearest = Infinity;
      let previous = frame.toLocal(body.translation());
      for (let step = 0; step < 720 * game.microsteps; step++) {
        world.step();
        const p = frame.toLocal(body.translation());
        if (
          process.env.FORK_SHORT_TRACE &&
          player === Number(process.env.FORK_TRACE_PLAYER ?? 1) &&
          speed === Number(process.env.FORK_TRACE_SPEED ?? 3) &&
          step % 40 === 0 &&
          step < 800
        )
          process.stderr.write(
            JSON.stringify({
              step,
              position: body.translation(),
              velocity: body.linvel(),
            }) + "\n",
          );
        if (
          process.env.FORK_SHORT_CONTACTS &&
          player === Number(process.env.FORK_TRACE_PLAYER ?? 1) &&
          speed === Number(process.env.FORK_TRACE_SPEED ?? 3) &&
          step < 800
        )
          world.contactPairsWith(collider, (other) =>
            world.contactPair(collider, other, (manifold) => {
              let impulse = 0;
              for (let i = 0; i < manifold.numContacts(); i++)
                impulse += Math.max(0, manifold.contactImpulse(i));
              if (impulse < 0.005) return;
              const part = gameHandles.has(other.handle)
                ? "table"
                : junctionHandles.has(other.handle)
                  ? "junction"
                  : other.handle === track.handle ||
                      other.handle === curvedTrackCover(track)?.handle
                    ? "ingress"
                    : "fork";
              process.stderr.write(
                JSON.stringify({
                  step,
                  part,
                  impulse,
                  position: body.translation(),
                  velocity: body.linvel(),
                }) + "\n",
              );
            }),
          );
        nearest = Math.min(
          nearest,
          Math.hypot(p.x + 0.35, p.z, p.y - fork.floorHeight(p.x) - 0.0135),
        );
        if (
          previous.x < -0.3325 &&
          p.x >= -0.3325 &&
          Math.abs(p.z) <= 0.0115 &&
          p.y >= fork.floorHeight(p.x) &&
          p.y < fork.floorHeight(p.x) + 0.04
        )
          crossed = true;
        previous = p;
        if (crossed) break;
      }
      results.push({
        player,
        speed,
        crossed,
        nearestM: nearest,
        end: body.translation(),
      });
    } finally {
      game.dispose();
    }
  }
process.stdout.write(JSON.stringify(results, null, 2) + "\n");
