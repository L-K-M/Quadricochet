import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import type { PlayerId } from "../src/core/scoring";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";
import { CENTERED_OUTLET } from "../src/physics/crossfire-centered-layout";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import { CrossfireMouthWitness } from "./crossfire-mouth";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  ([1, 2, 3, 4] as PlayerId[]).flatMap((player) =>
    [2, 4].map((microsteps) => [player, microsteps] as const),
  ),
)(
  "carries player %s through the centered laboratory outlet at %s microsteps",
  (player, microsteps) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / (240 * microsteps);
    try {
      const lab = new CrossoverLab(world, { continuousInlets: true });
      const controller = new CrossoverController(lab);
      const receiver = (((player + 1) % 4) + 1) as PlayerId;
      buildCrossfireExitLab(world, receiver, false, { centering: true });
      const booster = new CrossfireBoosterLab(
        world,
        receiver,
        CENTERED_OUTLET.strikerSpeed,
        {
          centering: true,
        },
      );
      const sx = player === 1 || player === 4 ? -1 : 1;
      const sz = player <= 2 ? -1 : 1;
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
      for (let step = 0; step < 240 * microsteps; step++) world.step();
      const ball = { id: "ball", body, collider };
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player,
        ballId: ball.id,
      });
      const mouth = new CrossfireMouthWitness(
        -sx as -1 | 1,
        -sz as -1 | 1,
        true,
      );
      let previous = body.translation();
      let contacted = false,
        crossed = false,
        crossedLegacyPlane = false,
        speed = 0;
      for (
        let step = 0;
        step < 3500 * microsteps && !controller.fault && !booster.fault;
        step++
      ) {
        controller.beforeStep(world.timestep, Math.floor(step / microsteps), [
          ball,
        ]);
        booster.step(
          world.timestep,
          Math.floor(step / microsteps),
          [ball],
          ball.id,
        );
        world.step();
        controller.afterStep([ball]);
        booster.afterStep(world, ball);
        world.contactPair(booster.pusher.collider, collider, (m) => {
          for (let i = 0; i < m.numContacts(); i++)
            if (m.contactImpulse(i) > 1e-5) contacted = true;
        });
        const current = body.translation();
        if (previous.x * -sx < 0.52 && current.x * -sx >= 0.52) {
          crossedLegacyPlane = true;
          expect(booster["crossed"]).toBe(false);
        }
        if (mouth.observe(previous, current, booster["contacted"])) {
          crossed = true;
          const v = body.linvel();
          speed = Math.hypot(v.x, v.y, v.z);
        }
        previous = current;
        if (crossed && controller.phase === "idle" && booster.phase === "done")
          break;
      }
      expect(controller.fault).toBeNull();
      expect(booster.fault).toBeNull();
      expect(controller.exits).toEqual([ball.id]);
      expect(contacted).toBe(true);
      expect(crossedLegacyPlane).toBe(true);
      expect(crossed).toBe(true);
      expect(booster.phase).toBe("done");
      expect(speed).toBeGreaterThan(1.7);
      expect(speed).toBeLessThan(2.5);
    } finally {
      world.free();
    }
  },
  30000,
);
