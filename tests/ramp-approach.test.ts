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
