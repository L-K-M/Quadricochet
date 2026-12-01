import RAPIER from "@dimforge/rapier3d-compat";
await RAPIER.init();
const count = Number(process.argv[2] ?? 1000);
if (!Number.isSafeInteger(count) || count < 1)
  throw new RangeError("Invalid shot count");
let seed = 144;
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 0x100000000;
};
const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
world.timestep = 1 / 480;
let failures = 0;
try {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased(),
  );
  const bat = world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.0425, 0.01, 0.0125),
    body,
  );
  for (let shot = 0; shot < count; shot++) {
    const speed = 0.5 + 11.5 * random(),
      x = (random() - 0.5) * 0.05,
      y = (random() - 0.5) * 0.025;
    const ball = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, 0.037)
        .setLinvel(0, 0, -speed)
        .setCcdEnabled(true),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      ball,
    );
    let hit = false;
    for (let step = 0; step < 30; step++) {
      world.step();
      world.contactPair(bat, collider, (m) => {
        for (let i = 0; i < m.numContacts(); i++)
          if (m.contactImpulse(i) > 0) hit = true;
      });
      if (hit || ball.translation().z < -0.04) break;
    }
    if (!hit) failures++;
    world.removeRigidBody(ball);
  }
  console.log(
    JSON.stringify({
      seed: 144,
      count,
      failures,
      scope: "stationary flat flipper, centered normal shots 0.5–12 m/s",
    }),
  );
  if (failures) process.exitCode = 1;
} finally {
  world.free();
}
