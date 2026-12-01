/** Single-ball proof of an uninstalled, guarded mechanical ramp booster. */
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { buildEarlyRampRouteLab } from "../src/physics/early-ramp-route-lab";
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
const driveSpeed = Number(process.env.RAMP_DRIVE_SPEED ?? 2.5);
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
    track = buildEarlyRampRouteLab(world, player),
    f = { x: 0.991 * sx, z: 0.134 * sz },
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
  const ball = spawnSteelBall(world, {
    x: holding.x - 0.134 * sx * offset,
    y: 0.207,
    z: holding.z + 0.991 * sz * offset,
  });
  pusher.collider.setActiveEvents(
    RAPIER.ActiveEvents.COLLISION_EVENTS |
      RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS,
  );
  pusher.collider.setContactForceEventThreshold(0);
  ball.collider.setActiveEvents(
    RAPIER.ActiveEvents.COLLISION_EVENTS |
      RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS,
  );
  let phase: "settling" | "staging" | "opening" | "driving" | "done" =
      "settling",
    stable = 0,
    contact = false,
    trackOverlapSteps = 0,
    atDrive = 0,
    crossedRear = false;
  let priorLocal = frame.toLocal(ball.body.translation());
  for (let step = 0; step < 240 * microsteps * 8; step++) {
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
      atDrive = step;
      trace({ step, phase, p, v });
    } else if (phase === "driving" && pusher.phase === "parked") {
      phase = "done";
      trace({ step, phase, p, v, contact });
    }
    gate.step(dt, sweeps);
    pusher.step(dt, sweeps, sweep);
    const before = ball.body.linvel();
    world.step(events);
    if (
      pusher.collider.intersectsShape(
        track.shape,
        track.translation(),
        track.rotation(),
      )
    )
      trackOverlapSteps++;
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
        trackDistance: track.contactCollider(ball.collider, 0.01)?.distance,
        crossedRear,
        feeder: feeder.phase,
      });
    if (phase === "done" && step > atDrive + 240 * microsteps * 3) break;
  }
  console.log(
    JSON.stringify({
      final: ball.body.translation(),
      player,
      microsteps,
      offset,
      driveSpeed,
      strikerHeight,
      trackOverlapSteps,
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
