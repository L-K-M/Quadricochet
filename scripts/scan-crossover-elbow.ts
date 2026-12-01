import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";

// Test a proposed dogleg plate path geometrically only; ball dynamics and
// moving traffic must be checked independently before accepting any candidate.
await RAPIER.init();
for (const route of [0, 1, 2, 3]) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const lab = new CrossoverLab(world, { continuousInlets: true });
    for (const gate of [...lab.inlets, ...lab.outlets]) gate.requestOpen(true);
    for (let i = 0; i < 120; i++) {
      for (const gate of [...lab.inlets, ...lab.outlets])
        gate.step(world.timestep, []);
      world.step();
    }
    lab.selectGuide(route);
    for (let i = 0; i < 320; i++) {
      lab.stepGuide(world.timestep, []);
      world.step();
    }
    const pusher = lab.pocketPushers[route];
    pusher.stage();
    for (let i = 0; i < 1000; i++) {
      if (pusher.phase === "staged") pusher.drive();
      if (pusher.phase === "retracting") break;
      pusher.step(world.timestep, []);
      world.step();
    }
    if (pusher.phase !== "retracting")
      throw new Error("Pusher did not finish first stroke");
    const start = pusher.body.translation();
    const sx = route === 0 || route === 3 ? 1 : -1;
    let first: object | null = null;
    for (let i = 1; i <= 40; i++) {
      pusher.body.setNextKinematicTranslation({
        x: start.x + sx * i * 0.001,
        y: start.y,
        z: start.z,
      });
      world.step();
      world.forEachCollider((other) => {
        if (
          !first &&
          other.handle !== pusher.collider.handle &&
          pusher.collider.intersectsShape(
            other.shape,
            other.translation(),
            other.rotation(),
          )
        )
          first = {
            millimetres: i,
            plate: pusher.collider.translation(),
            other: other.translation(),
            shape: other.shape.type,
          };
      });
    }
    process.stdout.write(
      `${JSON.stringify({ route: route + 1, start, first })}\n`,
    );
  } finally {
    world.free();
  }
}
