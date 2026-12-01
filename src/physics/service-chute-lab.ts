import RAPIER from "@dimforge/rapier3d-compat";
import { cornerFrame, cornerPoint } from "../table/corners";
import { MeterGate } from "./meter-gate";
import type { ServiceShieldPassageLab } from "./service-shield-passage-lab";

const installed = new WeakSet<ServiceShieldPassageLab>();

/**
 * Disposable, unsealed landing-chute experiment. The original tray roof is
 * removed: this is unsafe for live traffic until a guarded cover is designed.
 */
export class ServiceChuteLab {
  readonly fixed: RAPIER.Collider[] = [];
  readonly outerWall: MeterGate;
  readonly sideWalls: MeterGate[];
  constructor(readonly passage: ServiceShieldPassageLab) {
    const { tray } = passage;
    if (installed.has(passage)) throw new Error("Chute already installed");
    if (!tray.roof.isValid() || !passage.tunnel[0]?.isValid())
      throw new Error("Missing chute mounting surfaces");
    installed.add(passage);
    const { world, player } = tray;
    const frame = cornerFrame(player),
      side = player === 1 || player === 3 ? 1 : -1;
    const rotation = passage.tunnel[0].rotation();
    world.removeCollider(tray.roof, true);
    world.removeCollider(passage.tunnel[0], true);
    const add = (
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
      this.fixed.push(collider);
      return collider;
    };
    passage.tunnel[0] = add(0.264, 0.36, 0.205, 0.004, 0.005, 0.01);
    add(0.273, 0.35, 0.135, 0.002, 0.055, 0.015);
    this.sideWalls = [0.333, 0.367].map(
      (s) =>
        new MeterGate(
          world,
          cornerPoint(frame, 0.286, side * s, 0.1025),
          rotation,
          { x: 0.015, y: 0.0775, z: 0.002 },
          0.025,
          0.15,
        ),
    );
    for (const wall of this.sideWalls) wall.collider.setFriction(0.1);
    this.outerWall = new MeterGate(
      world,
      cornerPoint(frame, 0.31, side * 0.35, 0.1),
      rotation,
      { x: 0.002, y: 0.09, z: 0.022 },
      0.1,
      0.2,
    );
    this.outerWall.collider.setFriction(0.1);
  }
}
