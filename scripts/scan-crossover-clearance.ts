import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";

// Candidate scout: a passing sample is not a full moving-envelope proof.
await RAPIER.init();
const pusherSlope = Number(process.argv[2] ?? 1);
for (const stroke of [0.06, 0.09, 0.1, 0.12]) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const lab = new CrossoverLab(world, {
      continuousInlets: true,
      stroke,
      pusherSlope,
    });
    const gates = [...lab.inlets, ...lab.outlets];
    for (const gate of gates) gate.requestOpen(true);
    for (let i = 0; i < 120; i++) {
      for (const gate of gates) gate.step(world.timestep, []);
      world.step();
    }
    const results = [];
    for (let route = 0; route < 4; route++) {
      lab.selectGuide(route);
      for (let i = 0; i < 320; i++) {
        lab.stepGuide(world.timestep, []);
        world.step();
      }
      const pusher = lab.pocketPushers[route];
      pusher.stage();
      let overlap: object | null = null;
      for (let i = 0; i < 1000; i++) {
        if (pusher.phase === "staged") pusher.drive();
        pusher.step(world.timestep, []);
        world.step();
        world.forEachCollider((other) => {
          if (
            !overlap &&
            other.handle !== pusher.collider.handle &&
            pusher.collider.intersectsShape(
              other.shape,
              other.translation(),
              other.rotation(),
            )
          )
            overlap = {
              step: i,
              phase: pusher.phase,
              plate: pusher.collider.translation(),
              other: other.translation(),
              shape: other.shape.type,
            };
        });
        if (pusher.phase === "parked") break;
      }
      results.push({ route: route + 1, overlap, finalPhase: pusher.phase });
    }
    process.stdout.write(
      `${JSON.stringify({ stroke, pusherSlope, results })}\n`,
    );
  } finally {
    world.free();
  }
}
