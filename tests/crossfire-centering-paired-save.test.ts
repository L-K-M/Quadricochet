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
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";
import { CENTERED_OUTLET } from "../src/physics/crossfire-centered-layout";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import { buildReturnLab } from "../src/physics/return-lab";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import { CrossfireMouthWitness } from "./crossfire-mouth";
import { existingGameBalls } from "./game-ball-fixture";
import { crownLandingResponse } from "./crown-contact";

beforeAll(async () => {
  await RAPIER.init();
});
const PAIRED_DELAY = 256; // 266.7 ms at the 960 Hz integration rate.
function trial(
  player: PlayerId,
  delay: number,
  coilActivations?: { count: number },
): boolean {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world,
      lab = new CrossoverLab(world, { continuousInlets: true }),
      controller = new CrossoverController(lab);
    const existing = existingGameBalls(world);
    expect(existing).toHaveLength(4);
    let crown: RAPIER.Collider | undefined;
    world.forEachCollider((c) => {
      crown ??= c;
    });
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
    const mouth = new CrossfireMouthWitness(-sx as -1 | 1, -sz as -1 | 1, true);
    const balls = [ball, ...existing];
    const motions = () =>
      new Map(
        balls.map(({ id, body }) => [
          id,
          {
            from: body.translation(),
            velocity: body.linvel(),
            dt: world.timestep,
          },
        ]),
      );
    const fireCoils = (step: number, before: ReturnType<typeof motions>) => {
      if (!coilActivations) return;
      const contacts = [...game.bumpers, ...game.slings].flatMap((feature) =>
        feature
          .contacts(
            world,
            balls.map((ball) => ({ ...ball, motion: before.get(ball.id)! })),
          )
          .map((contact) => ({ feature, contact })),
      );
      contacts.sort(
        (a, b) =>
          (a.feature.id < b.feature.id
            ? -1
            : a.feature.id > b.feature.id
              ? 1
              : 0) ||
          (a.contact.ballId < b.contact.ballId
            ? -1
            : a.contact.ballId > b.contact.ballId
              ? 1
              : 0),
      );
      for (const { feature, contact } of contacts)
        if (
          feature.fire(Math.floor(step / game.microsteps), contact) &&
          contact.ballId === ball.id
        ) {
          coilActivations.count++;
          if (process.env.FORK_TRACE_CONTACTS)
            process.stderr.write(
              JSON.stringify({
                player,
                delay,
                feature: feature.id,
                step,
                impulse: contact.impulse,
              }) + "\n",
            );
        }
    };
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
    let redirected = false;
    let redirectOrigin: number | null = null;
    const observed = new Set<number>();
    const receiverColliders = new Set(
      game.flippers
        .filter((f) => f.player === receiver)
        .flatMap((f) => f.physics.colliders.map((c) => c.handle)),
    );
    const advanceControls = (step: number) => {
      for (const f of game.flippers.filter((f) => f.player === receiver)) {
        f.physics.setPressed(
          delay >= 0 &&
            outputStep >= 0 &&
            step - outputStep >= delay &&
            step - outputStep < delay + Math.round(0.2 / world.timestep),
        );
        f.physics.advance();
      }
    };
    const observeContact = (
      step: number,
      before: { x: number; y: number; z: number },
    ) => {
      if (outputStep < 0) return;
      const frame = cornerFrame(receiver),
        position = body.translation(),
        u =
          (position.x - frame.origin.x) * frame.inward.x +
          (position.y - frame.origin.y) * frame.inward.y +
          (position.z - frame.origin.z) * frame.inward.z;
      let interrupted = false;
      world.contactPairsWith(collider, (other) => {
        if (receiverColliders.has(other.handle)) return;
        world.contactPair(collider, other, (m) => {
          for (let i = 0; i < m.numContacts(); i++)
            if (m.contactImpulse(i) > 0.0025) interrupted = true;
        });
      });
      if (interrupted) redirectOrigin = null;
      if (redirectOrigin !== null && u >= redirectOrigin + 0.03)
        redirected = true;
      if (process.env.FORK_TRACE_CONTACTS && player === 3 && delay < 0)
        world.contactPairsWith(collider, (other) => {
          if (observed.has(other.handle)) return;
          world.contactPair(collider, other, (m) => {
            let impulse = 0;
            for (let i = 0; i < m.numContacts(); i++)
              impulse += Math.max(0, m.contactImpulse(i));
            if (impulse < 0.005) return;
            observed.add(other.handle);
            const named = [...game.bumpers, ...game.slings].find(
              (item) => item.collider.handle === other.handle,
            );
            process.stderr.write(
              JSON.stringify({
                player,
                dt: step - outputStep,
                feature: named?.id ?? "other",
                handle: other.handle,
                impulse,
                position: body.translation(),
                velocity: body.linvel(),
              }) + "\n",
            );
          });
        });
      for (const flipper of game.flippers.filter((f) => f.player === receiver))
        for (const fc of flipper.physics.colliders)
          world.contactPair(fc, collider, (m) => {
            if (m.numSolverContacts()) {
              let impulse = 0;
              for (let i = 0; i < m.numContacts(); i++)
                impulse += Math.max(0, m.contactImpulse(i));
              const v = body.linvel();
              const inwardBefore =
                before.x * frame.inward.x +
                before.y * frame.inward.y +
                before.z * frame.inward.z;
              const inwardAfter =
                v.x * frame.inward.x +
                v.y * frame.inward.y +
                v.z * frame.inward.z;
              if (impulse > 0.0025) contactStep = step;
              if (
                !interrupted &&
                impulse > 0.0025 &&
                inwardAfter > 0.1 &&
                inwardAfter - inwardBefore > 0.1
              )
                redirectOrigin ??= u;
            }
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
      advanceControls(step);
      const before = body.linvel();
      const beforeMotions = motions();
      world.step();
      controller.afterStep(balls);
      booster.afterStep(world, ball);
      fireCoils(step, beforeMotions);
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
        outputStep = step;
        const v = body.linvel();
        dischargeSpeed = Math.hypot(v.x, v.y, v.z);
        discharge = { ...q };
      }
      if (
        crossed &&
        !landed &&
        crown &&
        crownLandingResponse(crown, collider, before, body.linvel())
      ) {
        landed = true;
        landing = { ...q };
      }
      previous = q;
      observeContact(step, before);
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
      advanceControls(elapsedStep + post + 1);
      const before = body.linvel();
      const beforeMotions = motions();
      world.step();
      fireCoils(elapsedStep + post + 1, beforeMotions);
      observeContact(elapsedStep + post + 1, before);
    }
    if (process.env.FORK_TRACE)
      process.stderr.write(
        JSON.stringify({ player, delay, outputStep, contactStep, redirected }) +
          "\n",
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
    return redirected;
  } finally {
    game.dispose();
  }
}

it("timed receiving flippers redirect at least 70% and improve on rest by 30 points", () => {
  const players = [1, 2, 3, 4] as PlayerId[];
  const resting = players.map((player) => trial(player, -1));
  const timed = players.map((player) => trial(player, PAIRED_DELAY));
  const restRate = resting.filter(Boolean).length / players.length;
  const timedRate = timed.filter(Boolean).length / players.length;
  expect(timedRate).toBeGreaterThanOrEqual(0.7);
  expect(timedRate - restRate).toBeGreaterThanOrEqual(0.3);
}, 30000);

it("scouts paired arrivals with contact-driven bumper and sling coils", () => {
  const players = [1, 2, 3, 4] as PlayerId[];
  const activations = { count: 0 };
  const resting = players.map((player) => trial(player, -1, activations));
  const timed = players.map((player) =>
    trial(player, PAIRED_DELAY, activations),
  );
  const restRate = resting.filter(Boolean).length / players.length;
  const timedRate = timed.filter(Boolean).length / players.length;
  if (process.env.FORK_TRACE)
    process.stderr.write(
      JSON.stringify({ powered: true, resting, timed, activations }) + "\n",
    );
  expect(activations.count).toBeGreaterThan(0);
  expect(timedRate).toBeGreaterThanOrEqual(0.7);
  expect(timedRate - restRate).toBeGreaterThanOrEqual(0.3);
}, 60000);
