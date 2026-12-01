import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";

beforeAll(async () => {
  await RAPIER.init();
});

it("preserves the legacy outlet's completion rule without accepting its low exit speed", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const controller = new CrossoverController(
      new CrossoverLab(world, { continuousInlets: true }),
    );
    buildCrossfireExitLab(world, 4);
    const booster = new CrossfireBoosterLab(world, 4, 1.85);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0.16845, 0.235, -0.112)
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
    for (let i = 0; i < 480; i++) world.step();
    const ball = { id: "ball", body, collider };
    controller.request({
      tick: 0,
      microstep: 0,
      hitFraction: 0,
      player: 2,
      ballId: ball.id,
    });
    let previous = body.translation();
    let crossed = false;
    let speed = 0;
    for (let i = 0; i < 7000 && !controller.fault && !booster.fault; i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 2), [ball]);
      booster.step(world.timestep, Math.floor(i / 2), [ball], ball.id);
      world.step();
      controller.afterStep([ball]);
      booster.afterStep(world, ball);
      const p = body.translation(),
        v = body.linvel();
      if (
        previous.x * -1 < 0.52 &&
        p.x * -1 >= 0.52 &&
        v.x * -1 > 0 &&
        p.z > 0.14 &&
        p.z < 0.22 &&
        p.y > 0.08 &&
        p.y < 0.2
      ) {
        crossed = true;
        speed = Math.hypot(v.x, v.y, v.z);
      }
      previous = p;
      if (controller.phase === "idle" && booster.phase === "done") break;
    }
    expect(controller.fault).toBeNull();
    expect(controller.exits).toEqual([ball.id]);
    expect(booster["contacted"]).toBe(true);
    expect(crossed).toBe(true);
    expect(booster.fault).toBeNull();
    expect(booster.phase).toBe("done");
    // This behavior regression does not make the legacy shot release-ready.
    expect(speed).toBeLessThan(1.7);
  } finally {
    world.free();
  }
}, 30000);
