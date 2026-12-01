/** Search a straight experimental approach without changing the installed table. */
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import {
  buildRampApproach,
  rampApproachPoints,
  type RampApproachLayout,
} from "../src/physics/ramp-approach";
import { crownGradient, crownHeight } from "../src/table/crown";

await RAPIER.init();
function standalone(
  layout: RampApproachLayout,
  player: 1 | 2 | 3 | 4,
): { peak: number; progress: number } {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    buildRampApproach(world, player, layout);
    const [a, b] = rampApproachPoints(player, layout),
      start = new THREE.Vector3(a.x, a.y, a.z),
      direction = new THREE.Vector3(b.x, b.y, b.z).sub(start).normalize(),
      normal = new THREE.Vector3(0, 1, 0)
        .addScaledVector(direction, -direction.y)
        .normalize();
    const point = start
      .clone()
      .addScaledVector(direction, 0.03)
      .addScaledVector(normal, 0.014);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(point.x, point.y, point.z)
        .setLinvel(direction.x * 3, direction.y * 3, direction.z * 3)
        .setCcdEnabled(true),
    );
    world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
      body,
    );
    let peak = -Infinity,
      progress = -Infinity;
    for (let step = 0; step < 240; step++) {
      world.step();
      const p = body.translation();
      peak = Math.max(peak, p.y);
      if (p.y > 0.22)
        progress = Math.max(
          progress,
          new THREE.Vector3(p.x, p.y, p.z).sub(start).dot(direction),
        );
    }
    return { peak, progress };
  } finally {
    world.free();
  }
}
let considered = 0,
  clear = 0,
  spinner = 0,
  complete = 0;
for (const startX of [-0.502, -0.492, -0.482, -0.472, -0.462])
  for (const startZ of [-0.322, -0.312, -0.302, -0.292, -0.282, -0.272])
    for (const endX of [-0.18, -0.14, -0.12, -0.1, -0.08])
      for (const endZ of [-0.44, -0.48, -0.5, -0.52, -0.54, -0.56]) {
        const layout: RampApproachLayout = {
          startX,
          startZ,
          endX,
          endZ,
          endHeight: 0.22,
        };
        considered++;
        const game = new GameSimulation(1);
        try {
          const world = game.world;
          new CrossoverLab(world, { continuousInlets: true });
          const parts: RAPIER.Collider[] = [];
          world.forEachCollider((c) => parts.push(c));
          const ramp = buildRampApproach(world, 1, layout).collider;
          const blocked = parts.some(
            (c) =>
              c.handle !== game.crownCollider.handle &&
              c.handle !== game.spinners[0].collider.handle &&
              ramp.intersectsShape(c.shape, c.translation(), c.rotation()),
          );
          if (blocked) continue;
          clear++;
          const [entry, crest] = rampApproachPoints(1, layout),
            direction = new THREE.Vector3(
              crest.x - entry.x,
              0,
              crest.z - entry.z,
            ).normalize(),
            side = new THREE.Vector3(-direction.z, 0, direction.x);
          const x = entry.x - direction.x * 0.12 - side.x * 0.04,
            z = entry.z - direction.z * 0.12 - side.z * 0.04;
          if (Math.abs(x) > 1.2 || Math.abs(z) > 0.675) continue;
          const gradient = crownGradient(x, z);
          const body = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(x, crownHeight(x, z) + 0.0135, z)
              .setLinvel(
                direction.x * 3,
                (gradient.x * direction.x + gradient.z * direction.z) * 3,
                direction.z * 3,
              )
              .setCcdEnabled(true),
          );
          const collider = world.createCollider(
            RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
            body,
          );
          let hit = false,
            reached = false;
          for (let step = 0; step < 150 * game.microsteps; step++) {
            world.step();
            hit ||= game.spinners[0]
              .contacts(world, [{ id: "candidate", collider }])
              .some((c) => c.impulse > 0.001);
            const p = body.translation(),
              relative = new THREE.Vector3(p.x - entry.x, 0, p.z - entry.z);
            reached ||=
              relative.dot(direction) > 0.34 &&
              Math.abs(relative.dot(side)) < 0.02 &&
              p.y > 0.21 &&
              p.y < 0.26;
          }
          if (hit) spinner++;
          if (hit && reached) {
            const reflected = ([1, 2, 3, 4] as const).map((player) =>
              standalone(layout, player),
            );
            if (
              reflected.every(
                (sample) => sample.peak > 0.225 && sample.progress > 0.35,
              )
            ) {
              complete++;
              console.log(JSON.stringify({ layout, hit, reached, reflected }));
            }
          }
        } finally {
          game.dispose();
        }
      }
console.log(
  JSON.stringify({
    considered,
    clear,
    spinner,
    complete,
    note: "One-corner scout only; no candidate is installed.",
  }),
);
