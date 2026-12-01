import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import type { PlayerId } from "../src/core/scoring";
import { GameSimulation } from "../src/simulation/game";
import { crownLandingResponse } from "./crown-contact";
import { existingGameBalls } from "./game-ball-fixture";
import { cornerFrame } from "../src/table/corners";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";
import { CENTERED_OUTLET } from "../src/physics/crossfire-centered-layout";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import { buildReturnLab } from "../src/physics/return-lab";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import { CrossfireMouthWitness } from "./crossfire-mouth";

beforeAll(async () => {
  await RAPIER.init();
});
it.each([1, 2, 3, 4] as PlayerId[])(
  "sends player %s's crossfire into the receiving flipper region",
  (player) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const world = game.world,
        lab = new CrossoverLab(world, { continuousInlets: true }),
        controller = new CrossoverController(lab);
      const existing = existingGameBalls(world);
      expect(existing).toHaveLength(4);
      let crown: RAPIER.Collider | undefined;
      world.forEachCollider((candidate) => {
        crown ??= candidate;
      });
      expect(crown).toBeDefined();
      for (const receiver of [1, 2, 3, 4] as PlayerId[]) {
        const sx = receiver === 1 || receiver === 4 ? -1 : 1,
          sz = receiver <= 2 ? -1 : 1;
        buildReturnLab(world, receiver);
        buildCrossfireExitLab(world, receiver, false, { centering: true });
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
      const booster = new CrossfireBoosterLab(
        world,
        receiver,
        CENTERED_OUTLET.strikerSpeed,
        {
          centering: true,
        },
      );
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
      const ball = { id: "crossfire-test", body, collider };
      const mouth = new CrossfireMouthWitness(
        -sx as -1 | 1,
        -sz as -1 | 1,
        true,
      );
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
      let discharge: { x: number; y: number; z: number } | null = null;
      let outputStep = -1;
      let contactStep = -1;
      let elapsedStep = 0;
      const observeContact = (step: number) => {
        if (outputStep < 0) return;
        for (const flipper of game.flippers.filter(
          (f) => f.player === receiver,
        ))
          for (const fc of flipper.physics.colliders)
            world.contactPair(fc, collider, (m) => {
              let impulse = 0;
              for (let i = 0; i < m.numContacts(); i++)
                impulse += Math.max(0, m.contactImpulse(i));
              if (impulse > 0.0025) contactStep = step;
            });
      };
      let landing: { x: number; y: number; z: number } | null = null;
      let lastPhase = "";
      for (
        let step = 0;
        step < 3500 * game.microsteps && !controller.fault;
        step++
      ) {
        controller.beforeStep(
          world.timestep,
          Math.floor(step / game.microsteps),
          balls,
        );
        booster.step(
          world.timestep,
          Math.floor(step / game.microsteps),
          balls,
          ball.id,
        );
        const before = body.linvel();
        world.step();
        controller.afterStep(balls);
        booster.afterStep(world, ball);
        if (process.env.FORK_TRACE && booster.phase !== lastPhase) {
          process.stderr.write(
            JSON.stringify({
              player,
              phase: booster.phase,
              p: body.translation(),
              v: body.linvel(),
            }) + "\n",
          );
          lastPhase = booster.phase;
        }
        const q = body.translation();
        if (mouth.observe(previous, q, booster["contacted"])) {
          crossed = true;
          if (outputStep < 0) outputStep = step;
          const v = body.linvel();
          dischargeSpeed = Math.hypot(v.x, v.y, v.z);
          discharge = { ...q };
        }
        if (
          crossed &&
          !landed &&
          Math.abs(q.x) < 1.2 &&
          Math.abs(q.z) < 0.675 &&
          crownLandingResponse(crown!, collider, before, body.linvel())
        ) {
          landed = true;
          landing = { ...q };
        }
        previous = q;
        observeContact(step);
        elapsedStep = step;
        if (landed && controller.phase === "idle" && booster.phase === "done")
          break;
      }
      if (!landed && process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            position: body.translation(),
            velocity: body.linvel(),
            fault: controller.fault,
            crossed,
            exits: controller.exits,
          }) + "\n",
        );
      expect(controller.fault).toBeNull();
      expect(controller.exits).toEqual([ball.id]);
      expect(crossed).toBe(true);
      expect(dischargeSpeed).toBeGreaterThan(1.7);
      expect(dischargeSpeed).toBeLessThan(2.5);
      expect(landed).toBe(true);
      expect(booster.fault).toBeNull();
      expect(booster.phase).toBe("done");
      if (process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            dischargeSpeed,
            landing,
          }) + "\n",
        );
      for (let post = 0; post < 240 * game.microsteps; post++) {
        world.step();
        observeContact(elapsedStep + post + 1);
      }
      expect(contactStep).toBeGreaterThanOrEqual(
        outputStep + Math.ceil(0.2 / world.timestep),
      );
      const q = landing!,
        f = cornerFrame(receiver),
        d = { x: q.x - f.origin.x, y: q.y - f.origin.y, z: q.z - f.origin.z };
      const u = d.x * f.inward.x + d.y * f.inward.y + d.z * f.inward.z;
      const exit = discharge!;
      const exitU =
        (exit.x - f.origin.x) * f.inward.x +
        (exit.y - f.origin.y) * f.inward.y +
        (exit.z - f.origin.z) * f.inward.z;
      expect(exitU).toBeGreaterThan(0.45);
      expect(u).toBeGreaterThan(0.015);
      expect(q.x * -sx).toBeGreaterThan(0);
      expect(q.z * -sz).toBeGreaterThan(0);
    } finally {
      game.dispose();
    }
  },
  30000,
);
