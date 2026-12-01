import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import type { PlayerId } from "../src/core/scoring";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";

beforeAll(async () => {
  await RAPIER.init();
});
it.each([1, 2, 3, 4] as PlayerId[])(
  "physically carries player %s's crossover shot toward the opposite corner",
  (player) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world, { continuousInlets: true });
      const controller = new CrossoverController(lab);
      const receiver = (((player + 1) % 4) + 1) as PlayerId;
      buildCrossfireExitLab(world, receiver);
      const booster = new CrossfireBoosterLab(world, receiver);
      const sx = player === 1 || player === 4 ? -1 : 1,
        sz = player <= 2 ? -1 : 1;
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(sx * 0.16845, 0.235, sz * 0.112)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      const ballCollider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135)
          .setMass(0.08)
          .setFriction(PLAYFIELD_FRICTION)
          .setRestitution(PLAYFIELD_RESTITUTION),
        body,
      );
      for (let i = 0; i < 480; i++) world.step();
      const ball = { id: "ball", body, collider: ballCollider };
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player,
        ballId: ball.id,
      });
      let previous = body.translation(),
        crossed = false;
      let crossingSpeed = 0;
      let contact = false;
      let lastPhase = "";
      for (let i = 0; i < 7000 && !controller.fault; i++) {
        controller.beforeStep(world.timestep, Math.floor(i / 2), [ball]);
        booster.step(world.timestep, Math.floor(i / 2), [ball], ball.id);
        world.step();
        controller.afterStep([ball]);
        booster.afterStep(world, ball);
        world.contactPair(booster.pusher.collider, ballCollider, (manifold) => {
          if (manifold.numSolverContacts() > 0) contact = true;
        });
        for (const moving of [booster.pusher.collider, booster.gate.collider]) {
          const overlaps: number[] = [];
          world.forEachCollider((other) => {
            if (
              other.handle !== moving.handle &&
              other.handle !== ballCollider.handle &&
              moving.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            ) {
              overlaps.push(other.handle);
              if (process.env.FORK_TRACE)
                process.stderr.write(
                  JSON.stringify({
                    player,
                    i,
                    moving: moving.handle,
                    at: moving.translation(),
                    other: other.handle,
                    otherAt: other.translation(),
                    shape: other.shape.type,
                  }) + "\n",
                );
            }
          });
          expect(overlaps).toEqual([]);
        }
        if (process.env.FORK_TRACE && booster.phase !== lastPhase) {
          process.stderr.write(
            JSON.stringify({
              player,
              i,
              phase: booster.phase,
              p: body.translation(),
              v: body.linvel(),
              gate: booster.gate.openness,
              plate: booster.pusher.body.translation(),
            }) + "\n",
          );
          lastPhase = booster.phase;
        }
        const p = body.translation(),
          rx = -sx,
          rz = -sz;
        if (
          previous.x * rx < 0.52 &&
          p.x * rx >= 0.52 &&
          p.z * rz > 0.14 &&
          p.z * rz < 0.22 &&
          p.y > 0.08 &&
          p.y < 0.2
        ) {
          crossed = true;
          const velocity = body.linvel();
          crossingSpeed = Math.hypot(velocity.x, velocity.y, velocity.z);
        }
        previous = p;
        if (crossed && controller.phase === "idle" && booster.phase === "done")
          break;
      }
      if (!crossed && process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            p: body.translation(),
            v: body.linvel(),
            phase: controller.phase,
            booster: booster.phase,
            fault: controller.fault,
            exits: controller.exits,
          }) + "\n",
        );
      expect(controller.fault).toBeNull();
      expect(controller.exits).toEqual([ball.id]);
      expect(crossed).toBe(true);
      expect(booster.phase).toBe("done");
      expect(contact).toBe(true);
      if (process.env.FORK_TRACE)
        process.stderr.write(JSON.stringify({ player, crossingSpeed }) + "\n");
      expect(crossingSpeed).toBeGreaterThan(1.7);
      expect(crossingSpeed).toBeLessThan(2.5);
    } finally {
      world.free();
    }
  },
  30000,
);
