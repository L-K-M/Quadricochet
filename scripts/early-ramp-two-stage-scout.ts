/** Two physical booster pockets on an uninstalled ingress track. */
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { earlyRampRoutePoints } from "../src/physics/early-ramp-route-lab";
import {
  buildCurvedTrack,
  curvedTrackCover,
} from "../src/physics/curved-track";
import { MeterGate, type BallSweep } from "../src/physics/meter-gate";
import { PocketPusher } from "../src/physics/pocket-pusher";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { ForkFeeder } from "../src/physics/fork-feeder";
import { PlanarFrame } from "../src/physics/planar-frame";
import { CrossoverLab } from "../src/physics/crossover-lab";
import type { PlayerId } from "../src/core/scoring";
await RAPIER.init();
const playerValue = Number(process.env.RAMP_PLAYER ?? 1);
const microsteps = Number(process.env.RAMP_MICROSTEPS ?? 4);
const offset = Number(process.env.RAMP_OFFSET ?? 0);
const driveSpeed = Number(process.env.RAMP_DRIVE_SPEED ?? 1.5);
const strikerHeight = Number(process.env.RAMP_STRIKER_HEIGHT ?? 0.219);
if (
  ![1, 2, 3, 4].includes(playerValue) ||
  ![2, 4].includes(microsteps) ||
  !Number.isFinite(offset) ||
  Math.abs(offset) > 0.01 ||
  !Number.isFinite(driveSpeed) ||
  driveSpeed <= 0 ||
  !Number.isFinite(strikerHeight) ||
  strikerHeight < 0.2 ||
  strikerHeight > 0.24
)
  throw new RangeError("Invalid booster scout options");
const player = playerValue as PlayerId,
  sx = player === 1 || player === 4 ? 1 : -1,
  sz = player <= 2 ? 1 : -1;
const trace = (value: unknown) => {
  if (process.env.RAMP_TRACE) console.log(JSON.stringify(value));
};
const game = new GameSimulation(null, 4, 144, 0, microsteps);
const events = new RAPIER.EventQueue(true);
try {
  const world = game.world,
    route = earlyRampRoutePoints(player),
    f = { x: 0.991 * sx, z: 0.134 * sz };
  for (const index of [10, 11, 12]) route[index].y = 0.241;
  const pocketWidth = Number(process.env.RAMP_POCKET_WIDTH ?? 0.05);
  if (!Number.isFinite(pocketWidth) || pocketWidth < 0.05 || pocketWidth > 0.08)
    throw new RangeError("Invalid second pocket width");
  const track = buildCurvedTrack(
      world,
      route,
      0.05,
      0.08,
      Number(process.env.RAMP_COVER ?? 0),
      0.05,
      1,
      1,
      (p) => {
        const distance = Math.hypot(p.x + 0.14 * sx, p.z + 0.605 * sz);
        const blend = Math.max(0, Math.min(1, (0.095 - distance) / 0.05));
        return 0.05 + (pocketWidth - 0.05) * blend * blend * (3 - 2 * blend);
      },
    ),
    angle = -Math.atan2(f.z, f.x),
    q = { x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) };
  new CrossoverLab(world, { continuousInlets: true });
  const frame = new PlanarFrame(
    { x: -0.7 * sx, y: 0.25, z: -0.5 * sz },
    sx > 0 ? Math.PI : 0,
  );
  const fork = new ForkLab(world, Math.PI / 60, frame, COMPACT_FORK),
    feeder = new ForkFeeder(fork);
  fork.rear.requestOpen(true);
  const holding = { x: -0.124 * sx, y: strikerHeight, z: -0.458 * sz };
  const gate = new MeterGate(
    world,
    { x: -0.106 * sx, y: 0.218, z: -0.4556 * sz },
    q,
    { x: 0.004, y: 0.025, z: 0.024 },
    0.07,
    0.1,
  );
  const pusher = new PocketPusher(world, holding, f, 1, {
    parkAbove: true,
    halfWidth: 0.006,
    stroke: 0.06,
    driveSpeed,
  });
  const secondForward = { x: -0.83 * sx, z: 0.558 * sz },
    secondAngle = -Math.atan2(secondForward.z, secondForward.x),
    secondRotation = {
      x: 0,
      y: Math.sin(secondAngle / 2),
      z: 0,
      w: Math.cos(secondAngle / 2),
    },
    secondHolding = {
      x: Number(process.env.RAMP_SECOND_X ?? -0.14) * sx,
      y: 0.26,
      z: Number(process.env.RAMP_SECOND_Z ?? -0.605) * sz,
    };
  const secondGate = new MeterGate(
    world,
    {
      x: secondHolding.x + 0.02 * secondForward.x,
      y: 0.266,
      z: secondHolding.z + 0.02 * secondForward.z,
    },
    secondRotation,
    { x: 0.004, y: 0.025, z: 0.024 },
    0.07,
    0.1,
  );
  const secondPusher = new PocketPusher(
    world,
    secondHolding,
    secondForward,
    1,
    {
      parkAbove: true,
      halfWidth: Number(process.env.RAMP_SECOND_WIDTH ?? 0.006),
      stroke: 0.06,
      driveSpeed: Number(process.env.RAMP_SECOND_SPEED ?? 1.5),
    },
  );
  const movingParts = [
    gate.collider,
    pusher.collider,
    secondGate.collider,
    secondPusher.collider,
  ];
  const cover = curvedTrackCover(track);
  const trackParts = cover ? [track, cover] : [track];
  const sweptTrackHits = new Set<string>();
  const fromEntry = process.env.RAMP_FROM_ENTRY === "1";
  const entryCurve = new THREE.CatmullRomCurve3(route, false, "centripetal");
  const entryTangent = entryCurve.getTangent(0.025).normalize();
  const entryNormal = new THREE.Vector3(0, 1, 0)
    .addScaledVector(entryTangent, -entryTangent.y)
    .normalize();
  const entryPosition = entryCurve
    .getPoint(0.025)
    .addScaledVector(entryNormal, 0.014);
  const ball = spawnSteelBall(
    world,
    fromEntry
      ? entryPosition
      : {
          x: holding.x - 0.134 * sx * offset,
          y: 0.207,
          z: holding.z + 0.991 * sz * offset,
        },
  );
  if (fromEntry) {
    const entrySpeed = Number(process.env.RAMP_ENTRY_SPEED ?? 3);
    if (!Number.isFinite(entrySpeed) || entrySpeed <= 0 || entrySpeed > 8)
      throw new RangeError("Invalid ramp entry speed");
    ball.body.setLinvel(entryTangent.multiplyScalar(entrySpeed), true);
  }
  pusher.collider.setActiveEvents(
    RAPIER.ActiveEvents.COLLISION_EVENTS |
      RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS,
  );
  pusher.collider.setContactForceEventThreshold(0);
  secondPusher.collider.setActiveEvents(
    RAPIER.ActiveEvents.COLLISION_EVENTS |
      RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS,
  );
  secondPusher.collider.setContactForceEventThreshold(0);
  ball.collider.setActiveEvents(
    RAPIER.ActiveEvents.COLLISION_EVENTS |
      RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS,
  );
  let phase: "settling" | "staging" | "opening" | "driving" | "done" =
      "settling",
    stable = 0,
    contact = false,
    trackOverlapSteps = 0,
    secondPhase: "waiting" | "staging" | "opening" | "driving" | "done" =
      "waiting",
    secondStable = 0,
    secondOverlapSteps = 0,
    secondContact = false,
    crossedRear = false;
  let priorLocal = frame.toLocal(ball.body.translation());
  for (let step = 0; step < 240 * microsteps * 12; step++) {
    const p = ball.body.translation(),
      v = ball.body.linvel(),
      dt = world.timestep;
    const sweep: BallSweep = {
      from: p,
      to: { x: p.x + v.x * dt, y: p.y + v.y * dt, z: p.z + v.z * dt },
      radius: 0.0135,
    };
    const sweeps = [
      sweep,
      ...game.getBallBodies().map(({ body }) => {
        const p = body.translation(),
          v = body.linvel();
        return {
          from: p,
          to: { x: p.x + v.x * dt, y: p.y + v.y * dt, z: p.z + v.z * dt },
          radius: 0.0135,
        };
      }),
    ];
    if (feeder.phase === "idle") {
      if (crossedRear) fork.rear.requestOpen(false);
      fork.rear.step(dt, sweeps);
      const local = frame.toLocal(p);
      if (
        crossedRear &&
        fork.rear.openness < 0.001 &&
        local.x >= -0.32 &&
        local.x <= -0.225 &&
        Math.abs(local.z) <= 0.01 &&
        local.y >= fork.floorHeight(local.x) &&
        local.y <= fork.floorHeight(local.x) + 0.04 &&
        speedOf(v) < 0.05
      )
        feeder.begin(
          { id: "boosted", body: ball.body },
          Math.floor(step / microsteps),
        );
    } else
      feeder.step(dt, Math.floor(step / microsteps), [
        { id: "boosted", body: ball.body },
        ...game.getBallBodies().map(({ id, body }) => ({ id, body })),
      ]);
    const speed = Math.hypot(v.x, v.y, v.z),
      dist = Math.hypot(p.x - holding.x, p.z - holding.z);
    const secondDistance = Math.hypot(
      p.x - secondHolding.x,
      p.z - secondHolding.z,
    );
    if (secondPhase === "waiting") {
      secondStable =
        secondDistance < 0.012 && speed < 0.05 ? secondStable + 1 : 0;
      if (secondStable >= Math.round(0.05 / dt)) {
        if (!process.env.RAMP_NO_ALIGN)
          secondPusher.align({ x: p.x, y: secondHolding.y, z: p.z });
        secondPusher.stage();
        secondPhase = "staging";
        trace({ step, secondPhase, p, v });
      }
    } else if (secondPhase === "staging" && secondPusher.phase === "staged") {
      secondGate.requestOpen(true);
      secondPhase = "opening";
      trace({ step, secondPhase, p, v });
    } else if (secondPhase === "opening" && secondGate.openness > 0.999) {
      secondPusher.drive();
      secondPhase = "driving";
      trace({ step, secondPhase, p, v });
    } else if (secondPhase === "driving" && secondPusher.phase === "parked") {
      secondPhase = "done";
      trace({ step, secondPhase, p, v });
    }
    if (phase === "settling") {
      stable = dist < 0.012 && speed < 0.025 ? stable + 1 : 0;
      if (stable >= Math.round(0.1 / dt)) {
        pusher.align({ x: p.x, y: holding.y, z: p.z });
        pusher.stage();
        phase = "staging";
        trace({ step, phase, p, v });
      }
    } else if (phase === "staging" && pusher.phase === "staged") {
      gate.requestOpen(true);
      phase = "opening";
      trace({ step, phase, p, v });
    } else if (phase === "opening" && gate.openness > 0.999) {
      pusher.drive();
      phase = "driving";
      trace({ step, phase, p, v });
    } else if (phase === "driving" && pusher.phase === "parked") {
      phase = "done";
      trace({ step, phase, p, v, contact });
    }
    const previousMoving = movingParts.map((part) => part.translation());
    gate.step(dt, sweeps);
    pusher.step(dt, sweeps, sweep);
    secondGate.step(dt, sweeps);
    secondPusher.step(dt, sweeps, sweep);
    const before = ball.body.linvel();
    world.step(events);
    if (process.env.RAMP_CLEARANCE) {
      for (const [movingIndex, part] of movingParts.entries()) {
        const before = previousMoving[movingIndex],
          after = part.translation();
        const delta = {
          x: after.x - before.x,
          y: after.y - before.y,
          z: after.z - before.z,
        };
        for (const [trackIndex, obstacle] of trackParts.entries()) {
          if (
            part.shape.castShape(
              before,
              part.rotation(),
              delta,
              obstacle.shape,
              obstacle.translation(),
              obstacle.rotation(),
              { x: 0, y: 0, z: 0 },
              0,
              1,
              true,
            )
          )
            sweptTrackHits.add(`${movingIndex}:${trackIndex}`);
        }
      }
    }
    if (
      pusher.collider.intersectsShape(
        track.shape,
        track.translation(),
        track.rotation(),
      )
    )
      trackOverlapSteps++;
    if (
      secondPusher.collider.intersectsShape(
        track.shape,
        track.translation(),
        track.rotation(),
      )
    )
      secondOverlapSteps++;
    const after = ball.body.linvel(),
      a = pusher.collider.contactCollider(ball.collider, 0.0003),
      b = ball.collider.contactCollider(pusher.collider, 0.0003);
    const local = frame.toLocal(ball.body.translation());
    if (
      priorLocal.x < -0.35 &&
      local.x >= -0.35 &&
      Math.abs(local.z) < 0.02 &&
      local.y >= fork.floorHeight(local.x) &&
      local.y <= fork.floorHeight(local.x) + 0.04
    )
      crossedRear = true;
    priorLocal = local;
    events.drainCollisionEvents((a, b, started) => {
      if (
        (a === ball.collider.handle && b === pusher.collider.handle) ||
        (b === ball.collider.handle && a === pusher.collider.handle)
      )
        trace({ step, strikerEvent: started, before, after, phase });
    });
    events.drainContactForceEvents((event) => {
      const a = event.collider1(),
        b = event.collider2();
      if (
        secondPhase === "driving" &&
        ((a === ball.collider.handle && b === secondPusher.collider.handle) ||
          (b === ball.collider.handle && a === secondPusher.collider.handle)) &&
        event.totalForceMagnitude() > 0
      )
        secondContact = true;
      if (
        phase === "driving" &&
        ((a === ball.collider.handle && b === pusher.collider.handle) ||
          (b === ball.collider.handle && a === pusher.collider.handle))
      ) {
        const force = event.totalForceMagnitude();
        if (force > 0) {
          contact = true;
          trace({
            step,
            strikerForce: force,
            impulse: force * dt,
            before,
            after,
          });
        }
      }
    });
    if (
      phase === "driving" &&
      a &&
      b &&
      a.distance <= 0.0003 &&
      b.distance <= 0.0003 &&
      Math.hypot(
        after.x - before.x,
        after.y - before.y + 9.81 * dt,
        after.z - before.z,
      ) > 0.001
    )
      contact = true;
    if (step % (240 * microsteps) === 0)
      trace({
        step,
        phase,
        p: ball.body.translation(),
        v: ball.body.linvel(),
        gate: gate.openness,
        pusher: pusher.phase,
        secondPhase,
        trackDistance: track.contactCollider(ball.collider, 0.01)?.distance,
        crossedRear,
        feeder: feeder.phase,
      });
    if (feeder.phase === "ready" || feeder.fault) break;
  }
  console.log(
    JSON.stringify({
      final: ball.body.translation(),
      player,
      fromEntry,
      microsteps,
      offset,
      driveSpeed,
      strikerHeight,
      trackOverlapSteps,
      secondPhase,
      secondOverlapSteps,
      secondContact,
      sweptTrackHits: [...sweptTrackHits],
      velocity: ball.body.linvel(),
      phase,
      contact,
      crossedRear,
      feeder: feeder.phase,
      feederFault: feeder.fault,
    }),
  );
} finally {
  events.free();
  game.dispose();
}

function speedOf(v: { x: number; y: number; z: number }): number {
  return Math.hypot(v.x, v.y, v.z);
}
