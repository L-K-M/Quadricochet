import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { curvedTrackCover } from "../src/physics/curved-track";
import {
  buildForkIngressLab,
  forkIngressPoints,
} from "../src/physics/fork-ingress-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([0.0136, 0.04, 0.075])(
  "samples ball centers %s m above the ingress floor against adjacent hardware",
  (height) => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const world = game.world;
      new CrossoverLab(world, { continuousInlets: true });
      const tracks = ([1, 2, 3, 4] as const).map((player) =>
        buildForkIngressLab(world, player),
      );
      let floor: RAPIER.Collider | undefined;
      world.forEachCollider((c) => {
        floor ??= c;
      });
      world.step();
      const conflicts: {
        player: number;
        t: number;
        side: number;
        collider: number;
      }[] = [];
      for (const player of [1, 2, 3, 4] as const) {
        const curve = new THREE.CatmullRomCurve3(
          forkIngressPoints(player),
          false,
          "centripetal",
        );
        for (let sample = 3; sample <= 40; sample++) {
          const t = sample / 40,
            tangent = curve.getTangent(t).normalize(),
            normal = new THREE.Vector3(0, 1, 0)
              .addScaledVector(tangent, -tangent.y)
              .normalize(),
            lateral = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
          for (const side of [-0.016, 0, 0.016]) {
            const center = curve
              .getPoint(t)
              .addScaledVector(normal, height)
              .addScaledVector(lateral, side);
            world.intersectionsWithShape(
              center,
              { x: 0, y: 0, z: 0, w: 1 },
              new RAPIER.Ball(0.0135),
              (other) => {
                if (
                  other.handle !== tracks[player - 1].handle &&
                  other.handle !==
                    curvedTrackCover(tracks[player - 1])?.handle &&
                  !other.isSensor() &&
                  !(t <= 0.15 && other.handle === floor?.handle) &&
                  !(
                    t <= 0.15 &&
                    other.handle === game.spinners[player - 1].collider.handle
                  )
                )
                  conflicts.push({ player, t, side, collider: other.handle });
                return true;
              },
            );
          }
        }
      }
      expect(conflicts).toEqual([]);
    } finally {
      game.dispose();
    }
  },
  30000,
);
