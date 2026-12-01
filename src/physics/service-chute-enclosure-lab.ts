import RAPIER from "@dimforge/rapier3d-compat";
import { cornerFrame, cornerPoint } from "../table/corners";
import type { ServiceChuteLab } from "./service-chute-lab";

/** Disposable enclosure candidate. Its striker slot and moving walls are unverified. */
export class ServiceChuteEnclosureLab {
  readonly colliders: RAPIER.Collider[] = [];
  constructor(readonly chute: ServiceChuteLab) {
    const { tray } = chute.passage;
    const frame = cornerFrame(tray.player),
      side = tray.player === 1 || tray.player === 3 ? 1 : -1;
    const rotation = chute.outerWall.collider.rotation();
    const add = (
      u: number,
      s: number,
      h: number,
      hx: number,
      hy: number,
      hz: number,
    ) => {
      const p = cornerPoint(frame, u, side * s, h);
      this.colliders.push(
        tray.world.createCollider(
          RAPIER.ColliderDesc.cuboid(hx, hy, hz)
            .setTranslation(p.x, p.y, p.z)
            .setRotation(rotation)
            .setFriction(0.05),
        ),
      );
    };
    // Ceiling and sides enclose the high section around the retracting walls.
    add(0.29, 0.35, 0.32, 0.025, 0.002, 0.028);
    add(0.289, 0.324, 0.249, 0.024, 0.069, 0.002);
    add(0.3015, 0.376, 0.249, 0.0115, 0.069, 0.002);
    // Close the upper gap between the shield passage and the far side panel.
    add(0.2785, 0.376, 0.284, 0.0105, 0.034, 0.002);
    // Far face leaves a 24 mm slot for a striker, smaller than a 27 mm ball.
    add(0.315, 0.327, 0.164, 0.002, 0.154, 0.001);
    add(0.315, 0.363, 0.164, 0.002, 0.154, 0.011);
    add(0.315, 0.34, 0.224, 0.002, 0.094, 0.012);
    // Join the short upper shield to the near side of the enclosure.
    add(0.255, 0.3325, 0.284, 0.002, 0.034, 0.0075);
  }
}
