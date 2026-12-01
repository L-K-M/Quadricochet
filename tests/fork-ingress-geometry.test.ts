import { expect, it } from "vitest";
import * as THREE from "three";
import { forkIngressPoints } from "../src/physics/fork-ingress-lab";
import { PlanarFrame } from "../src/physics/planar-frame";

it.each([1, 2, 3, 4] as const)(
  "aligns player %s's proposed ingress with the reversed fork entrance",
  (player) => {
    const sx = player === 1 || player === 4 ? -1 : 1;
    const sz = player <= 2 ? -1 : 1;
    const frame = new PlanarFrame(
      { x: sx * 0.7, y: 0.25, z: sz * 0.5 },
      sx < 0 ? Math.PI : 0,
    );
    const entrance = frame.toWorld({
      x: -0.45,
      y: Math.tan(Math.PI / 60) * 0.45,
      z: 0,
    });
    const curve = new THREE.CatmullRomCurve3(
      forkIngressPoints(player),
      false,
      "centripetal",
    );
    const end = curve.getPoint(1),
      tangent = curve.getTangent(1).normalize(),
      forward = frame.vectorToWorld({ x: 1, y: -Math.tan(Math.PI / 60), z: 0 });
    expect(
      end.distanceTo(new THREE.Vector3(entrance.x, entrance.y, entrance.z)),
    ).toBeLessThan(1e-8);
    expect(
      tangent.dot(
        new THREE.Vector3(forward.x, forward.y, forward.z).normalize(),
      ),
    ).toBeGreaterThan(0.9999);
  },
);
