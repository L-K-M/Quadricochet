import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import type { PlayerId } from "../src/core/scoring";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame } from "../src/table/corners";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import { buildReturnLab } from "../src/physics/return-lab";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import { crownLandingResponse } from "./crown-contact";
import { existingGameBalls } from "./game-ball-fixture";

beforeAll(async () => {
  await RAPIER.init();
});
it.each([1, 2, 3, 4] as PlayerId[])(
  "lands player %s's crossfire on the receiving corner's real approach",
  (player) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const world = game.world,
        lab = new CrossoverLab(world, {
          continuousInlets: true,
          driveSpeed: 2.8,
        }),
        controller = new CrossoverController(lab);
      const existing = existingGameBalls(world);
      expect(existing).toHaveLength(4);
      // The crown is created before any table or lab hardware.
      let crown: RAPIER.Collider | undefined;
      world.forEachCollider((part) => {
        crown ??= part;
      });
      for (const receiver of [1, 2, 3, 4] as PlayerId[]) {
        const sx = receiver === 1 || receiver === 4 ? -1 : 1,
          sz = receiver <= 2 ? -1 : 1;
        buildReturnLab(world, receiver);
        buildCrossfireExitLab(world, receiver);
        new ForkLab(
          world,
          Math.PI / 60,
          new PlanarFrame(
            { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
            sx < 0 ? 0 : Math.PI,
          ),
          COMPACT_FORK,
        );
      }
      const sx = player === 1 || player === 4 ? -1 : 1,
        sz = player <= 2 ? -1 : 1,
        receiver = (((player + 1) % 4) + 1) as PlayerId;
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(sx * 0.16845, 0.235, sz * 0.112)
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
      for (let i = 0; i < 240 * game.microsteps; i++) world.step();
      const ball = { id: "crossfire-test", body };
      const balls = [ball, ...existing];
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player,
        ballId: ball.id,
      });
      let previous = body.translation(),
        crossed = false,
        landed = false;
      let dischargeSpeed = 0;
      const trace: object[] = [];
      const impacts: object[] = [];
      for (
        let step = 0;
        step < 3500 * game.microsteps && !controller.fault;
        step++
      ) {
        const velocityBefore = body.linvel();
        controller.beforeStep(
          world.timestep,
          Math.floor(step / game.microsteps),
          balls,
        );
        world.step();
        controller.afterStep(balls);
        const q = body.translation(),
          rx = -sx,
          rz = -sz;
        if (
          process.env.FORK_TRACE &&
          controller.phase === "passing" &&
          step % (4 * game.microsteps) === 0 &&
          trace.length < 80
        )
          trace.push({
            step,
            position: q,
            velocity: body.linvel(),
            pusher: lab.pocketPushers[player - 1].phase,
          });
        if (
          process.env.FORK_TRACE &&
          controller.phase === "passing" &&
          impacts.length < 30
        )
          world.contactPairsWith(collider, (other) => {
            if (
              other.handle === crown?.handle ||
              other.handle === lab.deckCollider.handle
            )
              return;
            world.contactPair(collider, other, (manifold) => {
              let impulse = 0;
              for (let i = 0; i < manifold.numContacts(); i++)
                impulse += manifold.contactImpulse(i);
              if (impulse > 0.001)
                impacts.push({
                  step,
                  impulse,
                  position: q,
                  velocity: body.linvel(),
                  other: other.translation(),
                  guide: lab
                    .guideColliders()
                    .findIndex((part) => part.handle === other.handle),
                  inletTrack: lab.inletTracks.findIndex((parts) =>
                    parts.some((part) => part.collider.handle === other.handle),
                  ),
                  outletTrack: lab.outletTracks.findIndex((parts) =>
                    parts.some((part) => part.collider.handle === other.handle),
                  ),
                  pusher: lab.pocketPushers.findIndex(
                    (part) => part.collider.handle === other.handle,
                  ),
                });
            });
          });
        if (
          previous.x * rx < 0.49 &&
          q.x * rx >= 0.49 &&
          q.z * rz > 0.13 &&
          q.z * rz < 0.26 &&
          q.y > 0.08 &&
          q.y < 0.2
        ) {
          crossed = true;
          const v = body.linvel();
          dischargeSpeed = Math.hypot(v.x, v.y, v.z);
        }
        if (crossed && crown && Math.abs(q.x) < 1.2 && Math.abs(q.z) < 0.675)
          landed ||= crownLandingResponse(
            crown,
            collider,
            velocityBefore,
            body.linvel(),
          );
        previous = q;
        if (landed && controller.phase === "idle") break;
      }
      if (!landed && process.env.FORK_TRACE) {
        const nearby: object[] = [];
        world.forEachCollider((other) => {
          if (other.handle === collider.handle || other.isSensor()) return;
          const contact = collider.contactCollider(other, 0.002);
          if (contact)
            nearby.push({
              at: other.translation(),
              shape: other.shape.type,
              distance: contact.distance,
              deck: other.handle === lab.deckCollider.handle,
              inlet: lab.inlets.findIndex(
                (gate) => gate.collider.handle === other.handle,
              ),
              outlet: lab.outlets.findIndex(
                (gate) => gate.collider.handle === other.handle,
              ),
              inletTrack: lab.inletTracks.findIndex((parts) =>
                parts.some((part) => part.collider.handle === other.handle),
              ),
              outletTrack: lab.outletTracks.findIndex((parts) =>
                parts.some((part) => part.collider.handle === other.handle),
              ),
              guide: lab
                .guideColliders()
                .findIndex((part) => part.handle === other.handle),
            });
        });
        process.stderr.write(
          JSON.stringify({
            player,
            position: body.translation(),
            velocity: body.linvel(),
            fault: controller.fault,
            phase: controller.phase,
            aborted: controller.aborted,
            pusher: lab.pocketPushers[player - 1].phase,
            crossed,
            exits: controller.exits,
            trace,
            impacts,
            nearby,
          }) + "\n",
        );
      }
      expect(controller.fault).toBeNull();
      expect(controller.exits).toEqual([ball.id]);
      expect(crossed).toBe(true);
      expect(landed).toBe(true);
      if (process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            dischargeSpeed,
            landing: body.translation(),
          }) + "\n",
        );
      const q = body.translation(),
        f = cornerFrame(receiver),
        d = { x: q.x - f.origin.x, y: q.y - f.origin.y, z: q.z - f.origin.z };
      const u = d.x * f.inward.x + d.y * f.inward.y + d.z * f.inward.z;
      expect(u).toBeGreaterThan(0.45);
      expect(q.x * -sx).toBeGreaterThan(0);
      expect(q.z * -sz).toBeGreaterThan(0);
    } finally {
      game.dispose();
    }
  },
  30000,
);
