import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";

beforeAll(async () => {
  await RAPIER.init();
});

it("physically protects a held crossover ball from an incoming follower", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new CrossoverLab(world, { continuousInlets: true });
    const controller = new CrossoverController(lab);
    const makeBall = (
      x: number,
      y: number,
      z: number,
      vx = 0,
      vy = 0,
      vz = 0,
    ) => {
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(x, y, z)
          .setLinvel(vx, vy, vz)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
        body,
      );
      return body;
    };
    const held = makeBall(0.16845, 0.235, 0.112);
    for (let i = 0; i < 480; i++) world.step();
    const incoming = makeBall(
      0.38,
      0.257342,
      0.317028,
      -11.3154,
      -0.33732,
      -3.98088,
    );
    let safe = true;
    for (let i = 0; i < 2400; i++) {
      world.step();
      const p = held.translation(),
        q = incoming.translation();
      safe &&=
        p.x > 0.15 &&
        p.x < 0.46 &&
        p.y > 0.21 &&
        p.y < 0.35 &&
        q.x > 0.15 &&
        q.x < 0.46 &&
        q.y > 0.21 &&
        q.y < 0.35;
    }
    if (process.env.FORK_TRACE)
      process.stderr.write(
        JSON.stringify({
          held: held.translation(),
          incoming: incoming.translation(),
          hv: held.linvel(),
          iv: incoming.linvel(),
        }) + "\n",
      );
    expect(safe).toBe(true);
    const balls = [
      { id: "held", body: held },
      { id: "incoming", body: incoming },
    ];
    controller.request({
      tick: 0,
      microstep: 0,
      hitFraction: 0,
      player: 3,
      ballId: "held",
    });
    for (
      let i = 0;
      i < 10000 && !controller.fault && !controller.exits.length;
      i++
    ) {
      controller.beforeStep(world.timestep, Math.floor(i / 2), balls);
      world.step();
      controller.afterStep(balls);
    }
    expect(controller.fault).toBeNull();
    expect(controller.exits).toEqual(["held"]);
  } finally {
    world.free();
  }
}, 30000);
