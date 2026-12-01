import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  isRenderableCuboid,
  renderableCuboids,
} from "../src/ui/renderable-colliders";

beforeAll(async () => {
  await RAPIER.init();
});

it("accepts only live solid cuboids for static box rendering", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  try {
    const cuboid = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.1, 0.2, 0.3),
    );
    const sensor = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.1, 0.2, 0.3).setSensor(true),
    );
    const mesh = world.createCollider(
      RAPIER.ColliderDesc.trimesh(
        new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
        new Uint32Array([0, 1, 2]),
      ),
    );
    const removed = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.1, 0.2, 0.3),
    );
    world.removeCollider(removed, true);

    expect(isRenderableCuboid(cuboid)).toBe(true);
    expect(isRenderableCuboid(sensor)).toBe(false);
    expect(isRenderableCuboid(mesh)).toBe(false);
    expect(isRenderableCuboid(removed)).toBe(false);
    expect(isRenderableCuboid(null)).toBe(false);
    expect(isRenderableCuboid(undefined)).toBe(false);
    expect(
      renderableCuboids([null, sensor, mesh, removed, cuboid, undefined]),
    ).toEqual([cuboid]);
  } finally {
    world.free();
  }
});
