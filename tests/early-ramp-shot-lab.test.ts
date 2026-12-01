import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { COMPACT_FORK, ForkLab } from "../src/physics/fork-lab";
import { ForkFeeder } from "../src/physics/fork-feeder";
import { PlanarFrame } from "../src/physics/planar-frame";
import {
  buildEarlyRampRouteLab,
  earlyRampRoutePoints,
} from "../src/physics/early-ramp-route-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [3, 8].flatMap((speed) =>
      [0.0136, 0.0145].map((height) => [player, speed, height] as const),
    ),
  ),
)(
  "delivers player %s's %s m/s candidate route shot at normal offset %s into the reversed fork staging pocket",
  (player, sampleSpeed, startHeight) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const world = game.world;
      const otherBalls: { id: string; body: RAPIER.RigidBody }[] = [];
      world.forEachCollider((candidate) => {
        const parent = candidate.parent();
        if (
          candidate.shape.type === RAPIER.ShapeType.Ball &&
          parent?.isDynamic()
        )
          otherBalls.push({ id: `existing-${parent.handle}`, body: parent });
      });
      expect(otherBalls).toHaveLength(4);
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
      const crossover = new CrossoverLab(world, { continuousInlets: true });
      const track = buildEarlyRampRouteLab(world, player);
      const sx = player === 1 || player === 4 ? 1 : -1;
      const sz = player <= 2 ? 1 : -1;
      const frame = new PlanarFrame(
        { x: sx * -0.7, y: 0.25, z: sz * -0.5 },
        sx > 0 ? Math.PI : 0,
      );
      const fork = new ForkLab(world, Math.PI / 60, frame, COMPACT_FORK),
        feeder = new ForkFeeder(fork);
      fork.rear.requestOpen(true);
      for (let i = 0; i < 30 * game.microsteps; i++) {
        fork.rear.step(
          world.timestep,
          otherBalls.map(({ body }) => sweep(body)),
        );
        world.step();
      }
      expect(fork.rear.openness).toBeGreaterThan(0.999);
      const curve = new THREE.CatmullRomCurve3(
        earlyRampRoutePoints(player),
        false,
        "centripetal",
      );
      const startT = 0.025;
      const tangent = curve.getTangent(startT).normalize(),
        normal = new THREE.Vector3(0, 1, 0)
          .addScaledVector(tangent, -tangent.y)
          .normalize(),
        start = curve.getPoint(startT).addScaledVector(normal, startHeight);
      const speed = sampleSpeed;
      if (process.env.FORK_TRACE_CONTACTS) {
        const overlaps: { handle: number; distance: number; point: object }[] =
          [];
        world.forEachCollider((other) => {
          const contact = other.contactShape(
            new RAPIER.Ball(0.0135),
            start,
            { x: 0, y: 0, z: 0, w: 1 },
            0,
          );
          if (contact && contact.distance < -0.0001)
            overlaps.push({
              handle: other.handle,
              distance: contact.distance,
              point: other.translation(),
            });
        });
        process.stderr.write(
          JSON.stringify({ player, initialOverlaps: overlaps }) + "\n",
        );
      }
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(start.x, start.y, start.z)
          .setLinvel(tangent.x * speed, tangent.y * speed, tangent.z * speed)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135)
          .setMass(0.08)
          .setFriction(PLAYFIELD_FRICTION)
          .setRestitution(PLAYFIELD_RESTITUTION),
        body,
      );
      const ball = { id: "ingress", body };
      const tracePlayer = Number(process.env.FORK_TRACE_PLAYER ?? 1);
      let crossedRear = false;
      let priorLocal = frame.toLocal(body.translation());
      let nearest = Infinity;
      for (let step = 0; step < 720 * game.microsteps; step++) {
        if (feeder.phase === "idle") {
          const p = body.translation(),
            v = body.linvel();
          if (crossedRear) fork.rear.requestOpen(false);
          fork.rear.step(world.timestep, [
            sweep(body),
            ...otherBalls.map(({ body }) => sweep(body)),
          ]);
          const local = frame.toLocal(p);
          if (
            crossedRear &&
            fork.rear.openness < 0.001 &&
            local.x >= -0.32 &&
            local.x <= -0.225 &&
            Math.abs(local.z) <= 0.01 &&
            local.y >= fork.floorHeight(local.x) &&
            local.y <= fork.floorHeight(local.x) + 0.04 &&
            Math.hypot(v.x, v.y, v.z) < 0.05
          )
            feeder.begin(ball, Math.floor(step / game.microsteps));
        } else
          feeder.step(world.timestep, Math.floor(step / game.microsteps), [
            ball,
            ...otherBalls,
          ]);
        world.step();
        if (
          process.env.FORK_TRACE_CONTACTS &&
          player === tracePlayer &&
          step < 500
        )
          world.contactPairsWith(collider, (other) => {
            world.contactPair(collider, other, (manifold) => {
              let impulse = 0;
              for (let i = 0; i < manifold.numContacts(); i++)
                impulse += Math.max(0, manifold.contactImpulse(i));
              if (impulse > 0.001)
                process.stderr.write(
                  JSON.stringify({
                    step,
                    impulse,
                    isTrack: other.handle === track.handle,
                    inlet: crossover.inletTracks.findIndex((parts) =>
                      parts.some(
                        (part) => part.collider.handle === other.handle,
                      ),
                    ),
                    position: other.translation(),
                    body: body.translation(),
                  }) + "\n",
                );
            });
          });
        const p = body.translation();
        const local = frame.toLocal(p);
        if (
          priorLocal.x < -0.35 &&
          local.x >= -0.35 &&
          Math.abs(local.z) < 0.02 &&
          local.y >= fork.floorHeight(local.x) &&
          local.y <= fork.floorHeight(local.x) + 0.04
        )
          crossedRear = true;
        priorLocal = local;
        if (
          process.env.FORK_TRACE &&
          player === tracePlayer &&
          step < 500 &&
          step % 20 === 0
        )
          process.stderr.write(
            JSON.stringify({ step, p, velocity: body.linvel() }) + "\n",
          );
        const distance = Math.hypot(
          p.x * sx + 0.25,
          p.y - 0.287,
          p.z * sz + 0.5,
        );
        nearest = Math.min(nearest, distance);
        if (feeder.phase === "ready" || feeder.fault) break;
      }
      if (process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({ player, nearest, final: body.translation() }) + "\n",
        );
      expect(crossedRear).toBe(true);
      expect(feeder.fault).toBeNull();
      expect(feeder.phase).toBe("ready");
    } finally {
      game.dispose();
    }
  },
);
