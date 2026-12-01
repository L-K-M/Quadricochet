import { describe, expect, it } from "vitest";
import { sweptSwitch, type SwitchPlane } from "../src/physics/swept-switch";
const plane: SwitchPlane = {
  center: { x: 0, y: 0, z: 0 },
  normal: { x: 1, y: 0, z: 0 },
  horizontal: { x: 0, y: 0, z: 1 },
  vertical: { x: 0, y: 1, z: 0 },
  halfWidth: 0.02,
  halfHeight: 0.02,
  direction: 1,
};
describe("swept 3D switch", () => {
  it("catches a fast forward crossing and rejects wrong direction or height", () => {
    expect(
      sweptSwitch({ x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, plane, 0.0135),
    ).toBe(0.5);
    expect(
      sweptSwitch({ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, plane, 0.0135),
    ).toBeNull();
    expect(
      sweptSwitch(
        { x: -1, y: 0.1, z: 0 },
        { x: 1, y: 0.1, z: 0 },
        plane,
        0.0135,
      ),
    ).toBeNull();
  });
});
