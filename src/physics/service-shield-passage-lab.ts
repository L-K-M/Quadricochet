import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { cornerFrame, cornerPoint } from "../table/corners";
import type { ServiceTrayLab } from "./service-tray-lab";

const installed = new WeakSet<ServiceTrayLab>();

/** Disposable open-aperture experiment. It does not isolate airborne traffic. */
export class ServiceShieldPassageLab {
  readonly lower: RAPIER.Collider;
  readonly upper: RAPIER.Collider;
  readonly tunnel: RAPIER.Collider[] = [];

  constructor(readonly tray: ServiceTrayLab) {
    if (installed.has(tray)) throw new Error("Service shield already modified");
    const original = tray.fixed[6];
    if (!original?.isValid())
      throw new Error("Missing original service shield");
    installed.add(tray);
    const { world, player } = tray,
      frame = cornerFrame(player);
    const side = player === 1 || player === 3 ? 1 : -1;
    const x = new THREE.Vector3(frame.inward.x, frame.inward.y, frame.inward.z);
    const y = new THREE.Vector3(frame.normal.x, frame.normal.y, frame.normal.z);
    const z = new THREE.Vector3().crossVectors(x, y);
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    const piece = (h: number, hy: number) => {
      const p = cornerPoint(frame, 0.255, side * 0.365, h);
      return world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.002, hy, 0.025)
          .setTranslation(p.x, p.y, p.z)
          .setRotation(rotation)
          .setFriction(0.1),
      );
    };
    this.lower = piece(0.1285, 0.0665);
    this.upper = piece(0.296, 0.046);
    world.removeCollider(original, true);
    tray.fixed[6] = this.lower;
    tray.fixed.push(this.upper);
    const tunnelPart = (
      u: number,
      s: number,
      h: number,
      hx: number,
      hy: number,
      hz: number,
    ) => {
      const p = cornerPoint(frame, u, side * s, h);
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(p.x, p.y, p.z)
          .setRotation(rotation)
          .setFriction(0.1),
      );
      this.tunnel.push(collider);
    };
    // This covered passage is open at its far end; it is only a laboratory
    // fixture until a guarded connection closes that end against live balls.
    tunnelPart(0.275, 0.36, 0.205, 0.015, 0.005, 0.01);
    tunnelPart(0.269, 0.335, 0.23, 0.021, 0.02, 0.003);
    tunnelPart(0.269, 0.385, 0.23, 0.021, 0.02, 0.003);
    tunnelPart(0.269, 0.36, 0.248, 0.021, 0.002, 0.022);
  }
}
