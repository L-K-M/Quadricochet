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

it("recognizes an outlet-supported ball when Rapier reports no solver contact", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new CrossoverLab(world, { continuousInlets: true });
    const controller = new CrossoverController(lab);
    const outlet = buildCrossfireExitLab(world, 4);
    const booster = new CrossfireBoosterLab(world, 4);
    const rotation = booster.support.rotation();
    world.removeCollider(booster.support, true);
    for (const sign of [-1, 1]) {
      const vertices: number[] = [];
      for (const x of [-0.02, 0.02])
        for (const z of [0, sign * 0.017])
          vertices.push(x, 0.15 * Math.abs(z), z, x, -0.003, z);
      const shape = RAPIER.ColliderDesc.convexHull(Float32Array.from(vertices));
      if (!shape) throw new Error("Unable to build support fixture");
      world.createCollider(
        shape
          .setTranslation(-0.49, 0.141, 0.153401915)
          .setRotation(rotation)
          .setFriction(0.02),
      );
    }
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
    let witnessed = false;
    let witnessedAtStage = false;
    for (let step = 0; step < 7000 && booster.phase === "waiting"; step++) {
      controller.beforeStep(world.timestep, Math.floor(step / 2), [ball]);
      booster.step(world.timestep, Math.floor(step / 2), [ball], ball.id);
      world.step();
      controller.afterStep([ball]);
      booster.afterStep(world, ball);
      const p = body.translation(),
        v = body.linvel();
      if (
        Math.hypot(p.x + 0.495899, p.y - 0.150935, p.z - 0.157659) < 0.001 &&
        Math.hypot(v.x, v.y, v.z) < 0.003
      ) {
        const contact = outlet.contactCollider(collider, 0);
        let solverContacts = 0;
        world.contactPair(
          outlet,
          collider,
          (m) => (solverContacts += m.numSolverContacts()),
        );
        if (
          contact &&
          contact.distance < 0 &&
          contact.normal1.y > 0.5 &&
          solverContacts === 0
        ) {
          witnessed = true;
          if (String(booster.phase) === "staging") witnessedAtStage = true;
        }
      }
    }
    expect(witnessed).toBe(true);
    expect(booster.phase).toBe("staging");
    expect(witnessedAtStage).toBe(true);
    expect(booster.fault).toBeNull();
  } finally {
    world.free();
  }
}, 30000);
