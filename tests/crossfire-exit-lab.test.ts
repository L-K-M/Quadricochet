import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import type { PlayerId } from "../src/core/scoring";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";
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
      const sx = player === 1 || player === 4 ? -1 : 1,
        sz = player <= 2 ? -1 : 1;
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(sx * 0.16845, 0.235, sz * 0.112)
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
      for (let i = 0; i < 480; i++) world.step();
      const ball = { id: "ball", body };
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player,
        ballId: ball.id,
      });
      let previous = body.translation(),
        crossed = false;
      for (let i = 0; i < 7000 && !controller.fault; i++) {
        controller.beforeStep(world.timestep, Math.floor(i / 2), [ball]);
        world.step();
        controller.afterStep([ball]);
        const p = body.translation(),
          rx = -sx,
          rz = -sz;
        if (
          previous.x * rx < 0.49 &&
          p.x * rx >= 0.49 &&
          p.z * rz > 0.13 &&
          p.z * rz < 0.26 &&
          p.y > 0.08 &&
          p.y < 0.2
        )
          crossed = true;
        previous = p;
        if (crossed && controller.phase === "idle") break;
      }
      if (!crossed && process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            p: body.translation(),
            v: body.linvel(),
            phase: controller.phase,
            fault: controller.fault,
            exits: controller.exits,
          }) + "\n",
        );
      expect(controller.fault).toBeNull();
      expect(controller.exits).toEqual([ball.id]);
      expect(crossed).toBe(true);
    } finally {
      world.free();
    }
  },
  30000,
);
