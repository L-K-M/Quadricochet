import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import type { PlayerId } from "../src/core/scoring";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame } from "../src/table/corners";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { ForkController } from "../src/physics/fork-controller";
import { PlanarFrame } from "../src/physics/planar-frame";
import { buildReturnLab } from "../src/physics/return-lab";
import { crownLandingResponse } from "./crown-contact";
import { existingGameBalls } from "./game-ball-fixture";

beforeAll(async () => {
  await RAPIER.init();
});
it.each([1, 2, 3, 4] as PlayerId[])(
  "lands seat %s's return on the real playable surface",
  (player) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const world = game.world,
        sx = player === 1 || player === 4 ? -1 : 1,
        sz = player <= 2 ? -1 : 1;
      const existing = existingGameBalls(world);
      expect(existing).toHaveLength(4);
      let crown: RAPIER.Collider | undefined;
      world.forEachCollider((part) => {
        crown ??= part;
      });
      const frame = new PlanarFrame(
        { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
        sx < 0 ? 0 : Math.PI,
      );
      const fork = new ForkController(
        new ForkLab(world, Math.PI / 60, frame, COMPACT_FORK),
      );
      const returnTrack = buildReturnLab(world, player);
      const p = frame.toWorld({
        x: -0.11,
        y: fork.hardware.floorHeight(-0.11) + 0.01352,
        z: 0,
      });
      const v = frame.vectorToWorld({
        x: 1,
        y: -Math.tan(fork.hardware.slope),
        z: 0,
      });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setLinvel(v.x, v.y, v.z)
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
      for (let i = 0; i < 1200 * game.microsteps; i++) world.step();
      const ball = { id: "return-test", body };
      const balls = [ball, ...existing];
      fork.begin(ball, sx === sz ? -1 : 1);
      let previous = body.translation(),
        crossed = false,
        landed = false,
        crossedAt = -1,
        reportedCrown = false;
      for (let step = 0; step < 3000 * game.microsteps && !fork.fault; step++) {
        const velocityBefore = body.linvel();
        if (fork.phase !== "done")
          fork.beforeStep(
            world.timestep,
            Math.floor(step / game.microsteps),
            balls,
          );
        world.step();
        if (fork.phase !== "done") fork.afterStep(balls);
        const q = body.translation();
        if (
          crossed &&
          crown &&
          process.env.FORK_TRACE_CONTACTS &&
          !reportedCrown
        ) {
          const contact = crown.contactCollider(collider, 0.001);
          if (
            contact &&
            contact.distance <= 0.0001 &&
            contact.normal1.y > 0.5
          ) {
            reportedCrown = true;
            process.stderr.write(
              JSON.stringify({
                player,
                step,
                q,
                velocityBefore,
                velocity: body.linvel(),
                crownGeometry: contact,
              }) + "\n",
            );
          }
        }
        if (
          previous.x * sx < 0.6 &&
          q.x * sx >= 0.6 &&
          q.z * sz > 0.5 &&
          q.z * sz < 0.63 &&
          q.y > 0.08 &&
          q.y < 0.2
        )
          if (!crossed) {
            crossed = true;
            crossedAt = step;
          }
        if (
          process.env.FORK_TRACE_CONTACTS &&
          player === 1 &&
          crossed &&
          step - crossedAt < 600 &&
          (step - crossedAt) % 40 === 0
        ) {
          const contacts: { handle: number; crown: boolean; track: boolean }[] =
            [];
          world.contactPairsWith(collider, (other) => {
            world.contactPair(collider, other, (manifold) => {
              if (manifold.numSolverContacts() > 0)
                contacts.push({
                  handle: other.handle,
                  crown: other.handle === crown?.handle,
                  track: other.handle === returnTrack.handle,
                });
            });
          });
          process.stderr.write(
            JSON.stringify({ step, q, velocity: body.linvel(), contacts }) +
              "\n",
          );
        }
        if (crossed && crown && Math.abs(q.x) < 1.2 && Math.abs(q.z) < 0.675)
          landed ||= crownLandingResponse(
            crown,
            collider,
            velocityBefore,
            body.linvel(),
          );
        previous = q;
        if (landed && fork.phase === "done") break;
      }
      if (!landed && process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            position: body.translation(),
            velocity: body.linvel(),
            fault: fork.fault,
            crossed,
          }) + "\n",
        );
      if (landed && process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            landed: body.translation(),
            velocity: body.linvel(),
          }) + "\n",
        );
      expect(fork.fault).toBeNull();
      expect(crossed).toBe(true);
      expect(landed).toBe(true);
      const q = body.translation(),
        f = cornerFrame(player);
      const d = {
        x: q.x - f.origin.x,
        y: q.y - f.origin.y,
        z: q.z - f.origin.z,
      };
      const u = d.x * f.inward.x + d.y * f.inward.y + d.z * f.inward.z;
      const s = d.x * f.right.x + d.y * f.right.y + d.z * f.right.z;
      expect(u).toBeGreaterThan(0.12);
      expect(u).toBeLessThan(0.33);
      expect(Math.abs(s)).toBeGreaterThan(0.18);
      expect(Math.abs(s)).toBeLessThan(0.24);
    } finally {
      game.dispose();
    }
  },
  30000,
);
