import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import {
  buildRampApproach,
  rampApproachPoints,
} from "../src/physics/ramp-approach";
import type { PlayerId } from "../src/core/scoring";
import { GameSimulation } from "../src/simulation/game";
import { crownGradient, crownHeight } from "../src/table/crown";

beforeAll(async () => {
  await RAPIER.init();
});

// Routing-experiment target, not a passing gate. The recorded shot used to
// pass because an airborne ball clipped the end of the old spinner blade,
// which was centred on a 25 mm axle that a rolling ball could not pass under.
// The rotor now hangs from a 34 mm axle and no scanned shot both turns it
// and reaches this approach's crest: the approach line runs 73 mm beside
// the spinner. The approach must be realigned with the spinner first.
describe("ramp approach spinner shot", () => {
  it("records a playfield-to-crest shot with a real spinner contact in each reflected corner", () => {
    const [entry, crest] = rampApproachPoints(1);
    const direction = new THREE.Vector3(
      crest.x - entry.x,
      0,
      crest.z - entry.z,
    ).normalize();
    const side = new THREE.Vector3(-direction.z, 0, direction.x);
    const initialX = entry.x - direction.x * 0.12 - side.x * 0.04;
    const initialZ = entry.z - direction.z * 0.12 - side.z * 0.04;
    for (const player of [1, 2, 3, 4] as PlayerId[]) {
      const game = new GameSimulation(player),
        world = game.world;
      try {
        buildRampApproach(world, player);
        const sx = player === 1 || player === 4 ? 1 : -1,
          sz = player === 1 || player === 2 ? 1 : -1;
        const x = initialX * sx,
          z = initialZ * sz,
          dx = direction.x * sx,
          dz = direction.z * sz;
        const gradient = crownGradient(x, z);
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(x, crownHeight(x, z) + 0.0135, z)
            .setLinvel(dx * 3, (gradient.x * dx + gradient.z * dz) * 3, dz * 3)
            .setCcdEnabled(true),
        );
        const collider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
          body,
        );
        let hit = false,
          reached = false;
        for (let i = 0; i < 150 * game.microsteps; i++) {
          world.step();
          hit ||= game.spinners[player - 1]
            .contacts(world, [{ id: "shot", collider }])
            .some((c) => c.impulse > 0.001);
          const p = body.translation(),
            relative = new THREE.Vector3(
              p.x * sx - entry.x,
              0,
              p.z * sz - entry.z,
            );
          if (
            relative.dot(direction) > 0.34 &&
            Math.abs(relative.dot(side)) < 0.02 &&
            p.y > 0.21 &&
            p.y < 0.26
          )
            reached = true;
        }
        expect(hit).toBe(true);
        expect(reached).toBe(true);
      } finally {
        game.dispose();
      }
    }
  });
});
