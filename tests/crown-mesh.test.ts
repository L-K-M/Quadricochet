import { describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { bakeCrown } from "../src/table/bakeCrown";
import { crownHeight } from "../src/table/crown";

describe("crown mesh", () => {
  it("has shared vertices, upward winding and the analytic height", () => {
    const { positions: vertices, indices } = bakeCrown({
      segmentsX: 4,
      segmentsZ: 2,
    });
    expect(vertices.length).toBe(45);
    expect(indices.length).toBe(48);
    expect(vertices[3 * 7 + 1]).toBeCloseTo(crownHeight(0, 0));
    const a = indices[0] * 3,
      b = indices[1] * 3,
      c = indices[2] * 3;
    const y =
      (vertices[b + 2] - vertices[a + 2]) * (vertices[c] - vertices[a]) -
      (vertices[b] - vertices[a]) * (vertices[c + 2] - vertices[a + 2]);
    expect(y).toBeGreaterThan(0);
  });
  it("reflects triangle geometry across both center axes", () => {
    const columns = 8,
      rows = 4;
    const { indices } = bakeCrown({ segmentsX: columns, segmentsZ: rows });
    const triangles = new Set<string>();
    const key = (v: number[]) => v.sort((a, b) => a - b).join(",");
    for (let i = 0; i < indices.length; i += 3)
      triangles.add(key(Array.from(indices.slice(i, i + 3))));
    for (let i = 0; i < indices.length; i += 3) {
      const triangle = Array.from(indices.slice(i, i + 3));
      for (const [flipX, flipZ] of [
        [true, false],
        [false, true],
        [true, true],
      ]) {
        const reflected = triangle.map((index) => {
          const x = index % (columns + 1),
            z = Math.floor(index / (columns + 1));
          return (
            (flipZ ? rows - z : z) * (columns + 1) + (flipX ? columns - x : x)
          );
        });
        expect(triangles.has(key(reflected))).toBe(true);
      }
    }
    expect(() => bakeCrown({ segmentsX: 3 })).toThrow();
  });
  it("supports a real sphere under gravity on a slope", async () => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    try {
      world.timestep = 1 / 480;
      const mesh = bakeCrown();
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices),
      );
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0.4, crownHeight(0.4, 0) + 0.014, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      for (let i = 0; i < 480; i++) world.step();
      expect(ball.translation().x).toBeGreaterThan(0.42);
      expect(ball.translation().y).toBeGreaterThan(0);
    } finally {
      world.free();
    }
  });
});
