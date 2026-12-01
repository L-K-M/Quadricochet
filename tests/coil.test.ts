import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { ContactCoil } from "../src/mechanisms/coil";
beforeAll(async () => {
  await RAPIER.init();
});
describe("contact coil", () => {
  it("fires only on contact and respects its cooldown", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    try {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      const coil = new ContactCoil("pop", 24, 0.08);
      const hit = {
        direction: { x: 1, y: 0, z: 0 },
        point: { x: 0, y: 0, z: 0 },
      };
      expect(coil.fire(0, body, null)).toBe(false);
      expect(coil.fire(0, body, hit)).toBe(true);
      expect(coil.fire(23, body, hit)).toBe(false);
      expect(coil.fire(24, body, hit)).toBe(true);
      expect(body.linvel().x).toBeCloseTo(2);
    } finally {
      world.free();
    }
  });
});
