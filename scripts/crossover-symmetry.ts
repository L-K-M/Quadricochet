import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { CrossoverLab } from "../src/physics/crossover-lab";

await RAPIER.init();
const traces: THREE.Vector3[][] = [];
const mouthSteps: number[] = [];
const outletSteps: number[] = [];
const outletSpeeds: (number | null)[] = [];
for (let index = 0; index < 4; index++) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  world.numSolverIterations = Number(process.env.CROSSOVER_ITERATIONS ?? 4);
  try {
    const lab = new CrossoverLab(world, {
        guideIntercept: Number(process.env.CROSSOVER_INTERCEPT ?? 0.052),
        guideOffset: Number(process.env.CROSSOVER_GUIDE_OFFSET ?? 0.028),
        driveSpeed: Number(process.env.CROSSOVER_DRIVE_SPEED ?? 2.8),
        stroke: Number(process.env.CROSSOVER_STROKE ?? 0.06),
      }),
      sx = index === 0 || index === 3 ? -1 : 1,
      sz = index < 2 ? -1 : 1;
    const pusher = lab.pocketPushers[index],
      inlet = lab.inlets[index],
      outlet = lab.outlets[(index + 2) % 4];
    lab.selectGuide(index);
    for (let step = 0; step < 160; step++) {
      lab.stepGuide(world.timestep, []);
      world.step();
    }
    const start = new THREE.Vector3(sx * 0.3, 0.25, sz * 0.26),
      mouth = new THREE.Vector3(sx * 0.15, 0.22, sz * 0.11);
    const direction = mouth.clone().sub(start).normalize(),
      normal = new THREE.Vector3(0, 1, 0)
        .addScaledVector(direction, -direction.y)
        .normalize();
    const lateral = new THREE.Vector3()
      .crossVectors(direction, normal)
      .normalize();
    const position = start
      .addScaledVector(direction, 0.045)
      .addScaledVector(normal, 0.014)
      .addScaledVector(
        lateral,
        Number(process.env.CROSSOVER_INLET_OFFSET ?? 0) * sx * sz,
      );
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
      body,
    );
    for (let step = 0; step < 480; step++) world.step();
    outlet.requestOpen(true);
    let phase = 0,
      mouthStep = -1,
      outletStep = -1,
      outletSpeed: number | null = null;
    const trace: THREE.Vector3[] = [];
    for (let step = 0; step < 960; step++) {
      const from = body.translation(),
        velocity = body.linvel(),
        dt = world.timestep;
      const sweep = {
        from,
        to: {
          x: from.x + velocity.x * dt,
          y: from.y + velocity.y * dt,
          z: from.z + velocity.z * dt,
        },
        radius: 0.0135,
      };
      for (const gate of [inlet, outlet]) gate.step(dt, [sweep]);
      if (phase === 0 && outlet.openness > 0.999) {
        pusher.stage();
        phase = 1;
      }
      pusher.step(dt, [sweep], sweep);
      if (phase === 1 && pusher.phase === "staged") {
        inlet.requestOpen(true);
        phase = 2;
      }
      if (phase === 2 && inlet.openness > 0.999) {
        pusher.drive();
        phase = 3;
      }
      world.step();
      const p = body.translation(),
        reflected = new THREE.Vector3(-sx * p.x, p.y, -sz * p.z);
      trace.push(reflected);
      if (mouthStep < 0 && reflected.x > 0.15) mouthStep = step;
      const before = new THREE.Vector3(-sx * from.x, from.y, -sz * from.z);
      if (outletStep < 0 && before.x < 0.29 && reflected.x >= 0.29) {
        const fraction = (0.29 - before.x) / (reflected.x - before.x);
        const crossing = before.clone().lerp(reflected, fraction);
        if (
          Math.abs(crossing.z - 0.33) < 0.017 &&
          crossing.y > 0.19 &&
          crossing.y < 0.23 &&
          -sx * body.linvel().x > 0
        ) {
          outletStep = step;
          const v = body.linvel();
          outletSpeed = Math.hypot(v.x, v.y, v.z);
        }
      }
    }
    traces.push(trace);
    mouthSteps.push(mouthStep);
    outletSteps.push(outletStep);
    outletSpeeds.push(outletSpeed);
  } finally {
    world.free();
  }
}
let worst = 0;
// Once the first ball leaves the outlet trough, later free flight is outside this
// controlled route; compare matched samples up to that physical boundary.
const matchedSteps = outletSteps.some((step) => step < 0)
  ? 960
  : Math.min(...outletSteps);
for (let a = 0; a < 4; a++)
  for (let b = a + 1; b < 4; b++)
    for (let step = 0; step < matchedSteps; step++)
      worst = Math.max(worst, traces[a][step].distanceTo(traces[b][step]));
const timeSpread = outletSteps.some((step) => step < 0)
  ? null
  : (Math.max(...outletSteps) - Math.min(...outletSteps)) / 480;
console.log(
  JSON.stringify(
    {
      mouthSteps,
      outletSteps,
      outletSpeeds,
      maxReflectedPositionErrorMeters: worst,
      outletTimeSpreadSeconds: timeSpread,
    },
    null,
    2,
  ),
);
if (worst > 0.001 || timeSpread === null || timeSpread > 1 / 240)
  process.exitCode = 1;
