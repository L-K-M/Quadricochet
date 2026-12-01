import RAPIER from "@dimforge/rapier3d-compat";
import { FlipperMotion } from "../src/physics/flipper";
await RAPIER.init();
const count = Number(process.argv[2] ?? 1000);
if (!Number.isSafeInteger(count) || count < 1)
  throw new RangeError("Invalid shot count");
let seed = 145;
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 0x100000000;
};
let failures = 0;
for (let shot = 0; shot < count; shot++) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        0.0425,
        0,
        0,
      ),
    );
    const bat = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.0425, 0.01, 0.0125),
      body,
    );
    const motion = new FlipperMotion();
    motion.setPressed(true);
    const advance = () => {
      const a = motion.step();
      body.setNextKinematicTranslation({
        x: 0.0425 * Math.cos(a),
        y: 0,
        z: -0.0425 * Math.sin(a),
      });
      body.setNextKinematicRotation({
        x: 0,
        y: Math.sin(a / 2),
        z: 0,
        w: Math.cos(a / 2),
      });
      world.step();
      return a;
    };
    const phase = Math.floor(random() * 34);
    let angle = 0;
    for (let i = 0; i < phase; i++) angle = advance();
    const along = 0.02 + 0.05 * random(),
      y = (random() - 0.5) * 0.025,
      speed = 2 + 10 * random(),
      nx = Math.sin(angle),
      nz = Math.cos(angle);
    const ball = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(
          along * Math.cos(angle) + 0.037 * nx,
          y,
          -along * Math.sin(angle) + 0.037 * nz,
        )
        .setLinvel(-nx * speed, 0, -nz * speed)
        .setCcdEnabled(true),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      ball,
    );
    let hit = false;
    for (let i = 0; i < 30; i++) {
      advance();
      world.contactPair(bat, collider, (m) => {
        for (let j = 0; j < m.numContacts(); j++)
          if (m.contactImpulse(j) > 0) hit = true;
      });
      if (hit) break;
    }
    if (!hit) failures++;
  } finally {
    world.free();
  }
}
console.log(
  JSON.stringify({
    seed: 145,
    count,
    failures,
    scope: "rising flat flipper, 2–12 m/s, mid-shaft and varied stroke phase",
  }),
);
if (failures) process.exitCode = 1;
