import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import {
  buildRampApproach,
  rampApproachPoints,
} from "../src/physics/ramp-approach";
import type { PlayerId } from "../src/core/scoring";
import { GameSimulation } from "../src/simulation/game";

beforeAll(async () => {
  await RAPIER.init();
});

describe("ramp approach experiment", () => {
  it("allows the same energetic ball to climb each reflected trough", () => {
    for (const player of [1, 2, 3, 4] as PlayerId[]) {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        buildRampApproach(world, player);
        const points = rampApproachPoints(player);
        const start = new THREE.Vector3(points[0].x, points[0].y, points[0].z);
        const next = new THREE.Vector3(points[1].x, points[1].y, points[1].z);
        const direction = next.sub(start).normalize();
        const normal = new THREE.Vector3(0, 1, 0)
          .addScaledVector(direction, -direction.y)
          .normalize();
        const p = start
          .clone()
          .addScaledVector(direction, 0.03)
          .addScaledVector(normal, 0.014);
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(p.x, p.y, p.z)
            .setLinvel(direction.x * 3, direction.y * 3, direction.z * 3)
            .setCcdEnabled(true),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
          body,
        );
        let peak = -Infinity,
          climbed = false;
        for (let i = 0; i < 240; i++) {
          world.step();
          const p = body.translation();
          peak = Math.max(peak, p.y);
          const progress = new THREE.Vector3(p.x, p.y, p.z)
            .sub(start)
            .dot(direction);
          if (progress > 0.35 && p.y > 0.22) climbed = true;
        }
        expect(peak).toBeGreaterThan(0.225);
        expect(climbed).toBe(true);
      } finally {
        world.free();
      }
    }
  });
  it("clears existing table hardware when climbing the proposed approach", () => {
    for (const player of [1, 2, 3, 4] as PlayerId[]) {
      const game = new GameSimulation(player);
      const world = game.world;
      try {
        // This provisional crossfire approach occupies the space of the
        // installed return ramp it would replace, so it is checked against
        // the rest of the table with the return ramps removed.
        for (const ramp of game.ramps) {
          ramp.geometry.track.setEnabled(false);
          ramp.geometry.cover.setEnabled(false);
        }
        buildRampApproach(world, player);
        const points = rampApproachPoints(player);
        const start = new THREE.Vector3(points[0].x, points[0].y, points[0].z);
        const direction = new THREE.Vector3(
          points[1].x,
          points[1].y,
          points[1].z,
        )
          .sub(start)
          .normalize();
        const normal = new THREE.Vector3(0, 1, 0)
          .addScaledVector(direction, -direction.y)
          .normalize();
        const p = start
          .clone()
          .addScaledVector(direction, 0.03)
          .addScaledVector(normal, 0.014);
        const ball = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(p.x, p.y, p.z)
            .setLinvel(direction.x * 3, direction.y * 3, direction.z * 3)
            .setCcdEnabled(true),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
          ball,
        );
        let climbed = false;
        for (let i = 0; i < 120 * game.microsteps; i++) {
          world.step();
          const p = ball.translation();
          if (
            new THREE.Vector3(p.x, p.y, p.z).sub(start).dot(direction) > 0.35 &&
            p.y > 0.22
          )
            climbed = true;
        }
        expect(climbed).toBe(true);
      } finally {
        game.dispose();
      }
    }
  });
});
