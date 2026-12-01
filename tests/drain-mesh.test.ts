import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { bakeDrainMesh } from "../src/table/drain-mesh";
import {
  installCornerBarriers,
  installSumps,
} from "../src/physics/corner-barriers";
import { cornerFrame, cornerPoint } from "../src/table/corners";
beforeAll(async () => {
  await RAPIER.init();
});
describe("drain cutouts", () => {
  it("reflects cutout vertices about the table axes", () => {
    const { positions } = bakeDrainMesh();
    const key = (x: number, z: number) => `${x.toFixed(5)},${z.toFixed(5)}`;
    const points = new Set<string>();
    for (let i = 0; i < positions.length; i += 3)
      points.add(key(positions[i], positions[i + 2]));
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i],
        z = positions[i + 2];
      expect(points.has(key(-x, z))).toBe(true);
      expect(points.has(key(x, -z))).toBe(true);
    }
  });
  it("reflects triangle connectivity across both axes", () => {
    const { positions, indices } = bakeDrainMesh();
    const triangle = (i: number, sx: number, sz: number) =>
      Array.from(
        indices.slice(i, i + 3),
        (index) =>
          `${Math.round(positions[index * 3] * sx * 1e6)},${Math.round(positions[index * 3 + 2] * sz * 1e6)}`,
      )
        .sort()
        .join("|");
    const triangles = new Set<string>();
    for (let i = 0; i < indices.length; i += 3)
      triangles.add(triangle(i, 1, 1));
    for (let i = 0; i < indices.length; i += 3) {
      expect(triangles.has(triangle(i, -1, 1))).toBe(true);
      expect(triangles.has(triangle(i, 1, -1))).toBe(true);
    }
  });
  it("allows a ball to fall through each aperture", () => {
    const mesh = bakeDrainMesh();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices),
      );
      installCornerBarriers(world);
      const balls = ([1, 2, 3, 4] as const).map((player) => {
        const p = cornerFrame(player).origin;
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(p.x, p.y + 0.04, p.z)
            .setCcdEnabled(true),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
          body,
        );
        return body;
      });
      for (let i = 0; i < 240; i++) world.step();
      for (const ball of balls) expect(ball.translation().y).toBeLessThan(-0.2);
    } finally {
      world.free();
    }
  });
});
it("contains drained balls in the under-apron sumps", () => {
  const mesh = bakeDrainMesh();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    world.createCollider(
      RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices),
    );
    installCornerBarriers(world);
    installSumps(world);
    const balls = ([1, 2, 3, 4] as const).map((player) => {
      const p = cornerFrame(player).origin;
      const b = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y + 0.04, p.z)
          .setCcdEnabled(true),
      );
      world.createCollider(RAPIER.ColliderDesc.ball(0.0135).setMass(0.08), b);
      return b;
    });
    for (let i = 0; i < 960; i++) world.step();
    for (const ball of balls) {
      expect(ball.translation().y).toBeGreaterThan(-0.2);
      expect(ball.translation().y).toBeLessThan(-0.04);
    }
  } finally {
    world.free();
  }
});
it("contains an approach outside the drain gap behind a corner barrier", () => {
  const mesh = bakeDrainMesh();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    world.createCollider(
      RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices),
    );
    installCornerBarriers(world);
    const f = cornerFrame(1);
    const p = cornerPoint(f, 0.1, 0.15, 0.014);
    const ball = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setLinvel(-f.inward.x * 0.4, -f.inward.y * 0.4, -f.inward.z * 0.4)
        .setCcdEnabled(true),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(0.0135).setMass(0.08), ball);
    for (let i = 0; i < 240; i++) world.step();
    const q = ball.translation();
    const u =
      (q.x - f.origin.x) * f.inward.x +
      (q.y - f.origin.y) * f.inward.y +
      (q.z - f.origin.z) * f.inward.z;
    expect(u).toBeGreaterThan(-0.05);
  } finally {
    world.free();
  }
});
