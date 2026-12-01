import RAPIER from "@dimforge/rapier3d-compat";

/** Deterministic, isolated CCD rail impacts; this does not test flipper shots. */
async function main(): Promise<void> {
  const shots = 10_000,
    seed = 144;
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  let escaped = 0,
    noRebound = 0,
    deepest = 0;
  try {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.01, 0.2, 0.2)
        .setRestitution(0.5)
        .setFriction(0.1),
    );
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false),
    );
    world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135)
        .setMass(0.08)
        .setRestitution(0.5)
        .setFriction(0.1),
      body,
    );
    for (let shot = 0; shot < shots; shot++) {
      const speed = 0.5 + random() * 11.5,
        angle = ((random() * 2 - 1) * (Math.PI * 65)) / 180,
        vx = speed * Math.cos(angle),
        vz = speed * Math.sin(angle),
        impactZ = (random() * 2 - 1) * 0.07,
        y = (random() * 2 - 1) * 0.15;
      const travel = 0.08 - 0.0235;
      body.setTranslation(
        { x: -0.08, y, z: impactZ - (vz * travel) / vx },
        true,
      );
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      body.setLinvel({ x: vx, y: 0, z: vz }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      let bounced = false,
        crossed = false;
      const steps = Math.ceil((travel / vx) * 480) + 30;
      for (let step = 0; step < steps; step++) {
        world.step();
        const position = body.translation(),
          velocity = body.linvel();
        if (
          ![
            position.x,
            position.y,
            position.z,
            velocity.x,
            velocity.y,
            velocity.z,
          ].every(Number.isFinite)
        )
          throw new Error(`Non-finite state in shot ${shot}`);
        deepest = Math.max(deepest, position.x + 0.0235);
        if (position.x > 0.0235) crossed = true;
        if (velocity.x < -0.01) {
          bounced = true;
          break;
        }
      }
      if (crossed) escaped++;
      if (!bounced) noRebound++;
    }
    console.log(
      JSON.stringify({
        kind: "isolated-rail-impact",
        seed,
        shots,
        escaped,
        noRebound,
        deepestPenetrationM: Math.max(0, deepest),
      }),
    );
    if (escaped || noRebound) process.exitCode = 1;
  } finally {
    world.free();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
