import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it("physically supports a ball held at the outlet stop", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const track = buildCrossfireExitLab(world, 3);
    const booster = new CrossfireBoosterLab(world, 3);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0.491, 0.151, 0.164)
        .setCanSleep(false),
    );
    const ball = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    let supported = false;
    let manifolds = 0;
    let solverContacts = 0;
    for (let step = 0; step < 120; step++) {
      world.step();
      for (const floor of [track, booster.support])
        world.contactPair(floor, ball, (manifold) => {
          manifolds++;
          solverContacts += manifold.numSolverContacts();
          for (let i = 0; i < manifold.numContacts(); i++)
            if (manifold.contactImpulse(i) > 1e-5) supported = true;
        });
    }
    if (process.env.FORK_TRACE)
      process.stderr.write(
        JSON.stringify({ manifolds, solverContacts, p: body.translation() }) +
          "\n",
      );
    expect(supported).toBe(true);
  } finally {
    world.free();
  }
});
