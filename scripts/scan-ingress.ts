import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildCurvedTrack } from "../src/physics/curved-track";
import { forkIngressPoints } from "../src/physics/fork-ingress-lab";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { ForkFeeder } from "../src/physics/fork-feeder";
import { PlanarFrame } from "../src/physics/planar-frame";
import type { PlayerId } from "../src/core/scoring";

// Bounded candidate scout, not an acceptance test: only one corner is sampled.
// A candidate must still pass the full reflected, clearance and game fixtures.
await RAPIER.init();
const candidates: {
  name: string;
  heights: readonly (readonly [number, number])[];
  restitution?: number;
}[] = [
  { name: "current", heights: [] },
  {
    name: "lower-early",
    heights: [
      [2, 0.108],
      [3, 0.125],
      [4, 0.155],
      [5, 0.19],
      [6, 0.22],
    ],
  },
  {
    name: "higher-early",
    heights: [
      [2, 0.14],
      [3, 0.16],
      [4, 0.19],
      [5, 0.22],
      [6, 0.24],
    ],
  },
  {
    name: "gentle-climb",
    heights: [
      [2, 0.11],
      [3, 0.125],
      [4, 0.145],
      [5, 0.18],
      [6, 0.21],
      [7, 0.245],
      [8, 0.275],
    ],
  },
  {
    name: "low-crest",
    heights: [
      [7, 0.255],
      [8, 0.275],
      [9, 0.285],
    ],
  },
  {
    name: "high-crest",
    heights: [
      [7, 0.285],
      [8, 0.305],
      [9, 0.315],
    ],
  },
  { name: "steel-restitution-035", heights: [], restitution: 0.35 },
  { name: "steel-restitution-045", heights: [], restitution: 0.45 },
  { name: "steel-restitution-055", heights: [], restitution: 0.55 },
];
function shot(
  player: PlayerId,
  speed: number,
  offset: number,
  changes: readonly (readonly [number, number])[],
  restitution?: number,
) {
  const game = new GameSimulation(null, 4, 144),
    world = game.world;
  try {
    const existing: { id: string; body: RAPIER.RigidBody }[] = [];
    world.forEachCollider((c) => {
      const b = c.parent();
      if (c.shape.type === RAPIER.ShapeType.Ball && b?.isDynamic())
        existing.push({ id: `existing-${b.handle}`, body: b });
    });
    if (existing.length !== 4)
      throw new Error("Expected four existing game balls");
    new CrossoverLab(world, { continuousInlets: true });
    const points = forkIngressPoints(player);
    for (const [index, height] of changes) points[index].y = height;
    const track = buildCurvedTrack(
      world,
      points,
      0.07,
      0.1,
      1,
      0.07,
      1,
      1,
      undefined,
      0.1,
    );
    if (restitution !== undefined) track.setRestitution(restitution);
    const sx = player === 1 || player === 4 ? 1 : -1,
      sz = player <= 2 ? 1 : -1;
    const frame = new PlanarFrame(
      { x: sx * -0.7, y: 0.25, z: sz * -0.5 },
      sx > 0 ? Math.PI : 0,
    );
    const fork = new ForkLab(world, Math.PI / 60, frame, COMPACT_FORK),
      feeder = new ForkFeeder(fork);
    const sweep = (body: RAPIER.RigidBody) => {
      const p = body.translation(),
        v = body.linvel();
      return {
        from: p,
        to: {
          x: p.x + v.x * world.timestep,
          y: p.y + v.y * world.timestep,
          z: p.z + v.z * world.timestep,
        },
        radius: 0.0135,
      };
    };
    fork.rear.requestOpen(true);
    for (let i = 0; i < 30 * game.microsteps; i++) {
      fork.rear.step(
        world.timestep,
        existing.map(({ body }) => sweep(body)),
      );
      world.step();
    }
    if (fork.rear.openness < 0.999) return "blocked-gate";
    const curve = new THREE.CatmullRomCurve3(points, false, "centripetal"),
      t = 0.025;
    const tangent = curve.getTangent(t).normalize(),
      normal = new THREE.Vector3(0, 1, 0)
        .addScaledVector(tangent, -tangent.y)
        .normalize(),
      start = curve.getPoint(t).addScaledVector(normal, offset);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(start.x, start.y, start.z)
        .setLinvel(tangent.x * speed, tangent.y * speed, tangent.z * speed)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135)
        .setMass(0.08)
        .setFriction(PLAYFIELD_FRICTION)
        .setRestitution(PLAYFIELD_RESTITUTION),
      body,
    );
    const ball = { id: "ingress", body },
      balls = [ball, ...existing];
    let prior = frame.toLocal(body.translation()),
      crossed = false;
    for (let step = 0; step < 720 * game.microsteps; step++) {
      if (feeder.phase === "idle") {
        if (crossed) fork.rear.requestOpen(false);
        fork.rear.step(
          world.timestep,
          balls.map(({ body }) => sweep(body)),
        );
        const p = frame.toLocal(body.translation()),
          v = body.linvel();
        if (
          crossed &&
          fork.rear.openness < 0.001 &&
          p.x >= -0.32 &&
          p.x <= -0.225 &&
          Math.abs(p.z) <= 0.01 &&
          p.y >= fork.floorHeight(p.x) &&
          p.y <= fork.floorHeight(p.x) + 0.04 &&
          Math.hypot(v.x, v.y, v.z) < 0.05
        )
          feeder.begin(ball, Math.floor(step / game.microsteps));
      } else
        feeder.step(world.timestep, Math.floor(step / game.microsteps), balls);
      world.step();
      const p = frame.toLocal(body.translation());
      if (
        prior.x < -0.35 &&
        p.x >= -0.35 &&
        Math.abs(p.z) < 0.02 &&
        p.y >= fork.floorHeight(p.x) &&
        p.y <= fork.floorHeight(p.x) + 0.04
      )
        crossed = true;
      prior = p;
      if (feeder.phase === "ready") return "ready";
      if (feeder.fault) return `fault:${feeder.fault}`;
    }
    return crossed ? `crossed:${feeder.phase}` : "not-admitted";
  } finally {
    game.dispose();
  }
}
for (const candidate of candidates) {
  const outcomes = [];
  for (const speed of [3, 8])
    for (const offset of [0.0136, 0.0145])
      outcomes.push({
        speed,
        offset,
        result: shot(
          1,
          speed,
          offset,
          candidate.heights,
          candidate.restitution,
        ),
      });
  process.stdout.write(
    `${JSON.stringify({ candidate: candidate.name, player: 1, outcomes })}\n`,
  );
}
