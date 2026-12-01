import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { CrossoverLab } from "../src/physics/crossover-lab";

beforeAll(async () => {
  await RAPIER.init();
});
function vertices(colliders: readonly RAPIER.Collider[]): THREE.Vector3[] {
  return colliders.flatMap((collider) => {
    const half = collider.halfExtents()!,
      p = collider.translation(),
      r = collider.rotation();
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    return [-1, 1].flatMap((x) =>
      [-1, 1].flatMap((y) =>
        [-1, 1].map((z) =>
          new THREE.Vector3(x * half.x, y * half.y, z * half.z)
            .applyQuaternion(q)
            .add(new THREE.Vector3(p.x, p.y, p.z)),
        ),
      ),
    );
  });
}
function expectReflected(
  reference: readonly THREE.Vector3[],
  actual: readonly THREE.Vector3[],
  sx: number,
  sz: number,
): void {
  expect(actual).toHaveLength(reference.length);
  for (const point of reference) {
    const expected = new THREE.Vector3(point.x * sx, point.y, point.z * sz);
    expect(Math.min(...actual.map((p) => p.distanceTo(expected)))).toBeLessThan(
      1e-6,
    );
  }
}
describe("reflected crossover construction", () => {
  it("uses the same collider geometry under both axis reflections", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world);
      const local = (i: number) =>
        vertices([
          ...lab.inletTracks[i].map((part) => part.collider),
          ...lab.outletTracks[i].map((part) => part.collider),
          lab.inlets[i].collider,
          lab.outlets[i].collider,
          lab.pocketPushers[i].collider,
        ]);
      const reference = local(0);
      for (const [index, sx, sz] of [
        [1, -1, 1],
        [2, -1, -1],
        [3, 1, -1],
      ] as const)
        expectReflected(reference, local(index), sx, sz);
      const guides: THREE.Vector3[][] = [];
      for (let route = 0; route < 4; route++) {
        lab.selectGuide(route);
        for (let step = 0; step < 160; step++) {
          lab.stepGuide(world.timestep, []);
          world.step();
        }
        guides.push(vertices(lab.guideColliders()));
      }
      for (const [index, sx, sz] of [
        [1, -1, 1],
        [2, -1, -1],
        [3, 1, -1],
      ] as const)
        expectReflected(guides[0], guides[index], sx, sz);
    } finally {
      world.free();
    }
  });
});
