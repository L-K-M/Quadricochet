import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import {
  buildCrossfireLoopLab,
  crossfireLoopPoints,
} from "../src/physics/crossfire-loop-lab";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";

// Scout only: each ball starts in the candidate outlet; there is no connected
// entrance, crossing metering, booster, recovery, or game contact processing.
await RAPIER.init();
const result: object[] = [];
for (const player of [1, 2, 3, 4] as const)
  for (const speed of [1.5, 2, 3]) {
    const game = new GameSimulation(null, 4, 144);
    try {
      const world = game.world;
      new CrossoverLab(world, { continuousInlets: true });
      for (const corner of [1, 2, 3, 4] as const)
        buildCrossfireLoopLab(world, corner);
      const curve = new THREE.CatmullRomCurve3(
        crossfireLoopPoints(player),
        false,
        "centripetal",
      );
      const tangent = curve.getTangent(0.025).normalize();
      const normal = new THREE.Vector3(0, 1, 0)
        .addScaledVector(tangent, -tangent.y)
        .normalize();
      const start = curve.getPoint(0.025).addScaledVector(normal, 0.0136);
      const { body } = spawnSteelBall(world, start);
      body.setLinvel(
        { x: tangent.x * speed, y: tangent.y * speed, z: tangent.z * speed },
        true,
      );
      const end = curve.getPoint(1),
        endTangent = curve.getTangent(1).normalize();
      const along = (p: { x: number; y: number; z: number }) =>
        (p.x - end.x) * endTangent.x +
        (p.y - end.y) * endTangent.y +
        (p.z - end.z) * endTangent.z;
      let previous = along(body.translation()),
        crossed = false,
        outputSpeed = 0,
        nearest = Infinity;
      for (let step = 0; step < 480 * game.microsteps; step++) {
        world.step();
        const p = body.translation(),
          next = along(p);
        nearest = Math.min(
          nearest,
          Math.hypot(p.x - end.x, p.y - end.y, p.z - end.z),
        );
        if (
          previous < 0.0135 &&
          next >= 0.0135 &&
          Math.hypot(
            p.x - end.x - next * endTangent.x,
            p.y - end.y - next * endTangent.y,
            p.z - end.z - next * endTangent.z,
          ) < 0.035
        ) {
          const v = body.linvel();
          outputSpeed = Math.hypot(v.x, v.y, v.z);
          crossed = true;
          break;
        }
        previous = next;
      }
      result.push({
        player,
        speed,
        crossed,
        outputSpeed,
        nearest,
        end: body.translation(),
      });
    } finally {
      game.dispose();
    }
  }
process.stdout.write(JSON.stringify(result, null, 2) + "\n");
