import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import { buildReturnLab } from "../src/physics/return-lab";
import { COMPACT_FORK, ForkLab } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import { existingGameBalls } from "../tests/game-ball-fixture";
import type { PlayerId } from "../src/core/scoring";

// Candidate scout only: discharge, safety envelopes, full routing and saves need separate gates.
await RAPIER.init();
function run(
  player: PlayerId,
  driveSpeed: number,
  stroke: number,
  pusherSlope: number,
  dx: number,
  dz: number,
) {
  const game = new GameSimulation(null, 4, 144),
    world = game.world;
  try {
    const lab = new CrossoverLab(world, {
      continuousInlets: true,
      driveSpeed,
      stroke,
      pusherSlope,
    });
    const controller = new CrossoverController(lab),
      existing = existingGameBalls(world);
    for (const receiver of [1, 2, 3, 4] as const) {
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
      sz = player <= 2 ? -1 : 1;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(sx * (0.16845 + dx), 0.235, sz * (0.112 + dz))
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
    for (let i = 0; i < 240 * game.microsteps; i++) world.step();
    const ball = { id: "scout", body },
      balls = [ball, ...existing];
    controller.request({
      tick: 0,
      microstep: 0,
      hitFraction: 0,
      player,
      ballId: ball.id,
    });
    let exitTick: number | null = null;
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
      world.step();
      controller.afterStep(balls);
      if (controller.exits.length) {
        exitTick = step / game.microsteps;
        break;
      }
    }
    return {
      player,
      driveSpeed,
      stroke,
      pusherSlope,
      dx,
      dz,
      exitTick,
      phase: controller.phase,
      fault: controller.fault,
      position: body.translation(),
      velocity: body.linvel(),
    };
  } finally {
    game.dispose();
  }
}
const pusherSlope = Number(process.argv[2] ?? 1.1);
for (const player of [1, 2, 3, 4] as const)
  for (const [dx, dz] of [
    [0, 0],
    [-0.002, 0],
    [0.002, 0],
    [0, -0.002],
    [0, 0.002],
  ] as const)
    process.stdout.write(
      `${JSON.stringify(run(player, 2.8, 0.06, pusherSlope, dx, dz))}\n`,
    );
