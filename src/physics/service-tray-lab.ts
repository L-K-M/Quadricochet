import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { cornerFrame, cornerPoint } from "../table/corners";
import { ShooterFeedLab } from "./shooter-feed-lab";
import { ServicePusherLab } from "./service-pusher-lab";
import { MeterGate } from "./meter-gate";
import { ShooterLane } from "./shooter-lane";

const installed = new WeakSet<ShooterFeedLab>();

/** Inside-cabinet service passage, enabled only by the experimental game mode. */
export class ServiceTrayLab {
  readonly fixed: RAPIER.Collider[] = [];
  readonly pusher: ServicePusherLab;
  readonly gate: MeterGate;
  readonly entryGate: MeterGate;
  readonly stop: MeterGate;
  /** Transparent pitched cover keeps airborne balls out while exposing the service ball. */
  readonly roof: RAPIER.Collider;
  readonly ballStart: { x: number; y: number; z: number };
  constructor(
    readonly world: RAPIER.World,
    readonly player: PlayerId,
    readonly feed: ShooterFeedLab,
    readonly lane: ShooterLane,
  ) {
    if (
      feed.player !== player ||
      feed.world !== world ||
      lane.player !== player ||
      lane.world !== world ||
      !lane.feedOpening
    )
      throw new Error("Service tray and feeder mismatch");
    if (installed.has(feed)) throw new Error("Service tray already installed");
    installed.add(feed);
    const frame = cornerFrame(player);
    const side = player === 1 || player === 3 ? 1 : -1;
    const x = new THREE.Vector3(frame.inward.x, frame.inward.y, frame.inward.z);
    const y = new THREE.Vector3(frame.normal.x, frame.normal.y, frame.normal.z);
    const z = new THREE.Vector3().crossVectors(x, y);
    const q = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    const fixed = (
      u: number,
      s: number,
      h: number,
      hx: number,
      hy: number,
      hz: number,
    ) => {
      const p = cornerPoint(frame, u, side * s, h);
      this.fixed.push(
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(hx, hy, hz)
            .setTranslation(p.x, p.y, p.z)
            .setRotation(q)
            .setFriction(0.1),
        ),
      );
    };
    // Split the upper feeder wall in this disposable laboratory; the entry
    // gate occupies the ball-sized opening until a service transfer starts.
    world.removeCollider(feed.fixed[1], true);
    fixed(0.245, 0.316, 0.025, 0.005, 0.025, 0.024);
    // Keep the feeder's public collider list valid for presentation and
    // disposal; the remaining wall pieces belong to this tray.
    feed.fixed[1] = this.fixed[0];
    fixed(0.245, 0.393, 0.025, 0.005, 0.025, 0.003);
    fixed(0.245, 0.4165, 0.025, 0.005, 0.025, 0.0085);
    fixed(0.2725, 0.3475, 0.005, 0.0275, 0.005, 0.0275);
    // Join the tray's inner guide to the shooter rail. A ball-sized slit
    // between separate parallel rails trapped live balls at the center seam.
    fixed(0.2725, 0.295, 0.025, 0.0275, 0.025, 0.003);
    fixed(0.2765, 0.38, 0.025, 0.0235, 0.025, 0.003);
    // Keep airborne traffic out above the lowered entrance gate. The shield
    // sits beside the gate's vertical stroke rather than through it.
    fixed(0.255, 0.365, 0.202, 0.002, 0.14, 0.025);
    // Bridge the narrow recess beside the outer shooter rail and the tray
    // floor. Without this support a live ball can wedge below the tray edge.
    fixed(0.3, 0.309, 0.005, 0.03, 0.005, 0.011);
    const roofPosition = cornerPoint(frame, 0.286, side * 0.35, 0.17);
    const roofRotation = q
      .clone()
      .multiply(
        new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          -side * Math.atan(0.5),
        ),
      );
    this.roof = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.026, 0.002, 0.034)
        .setTranslation(roofPosition.x, roofPosition.y, roofPosition.z)
        .setRotation(roofRotation)
        .setFriction(0.05),
    );
    this.entryGate = new MeterGate(
      world,
      cornerPoint(frame, 0.25, side * 0.365, 0.035),
      q,
      { x: 0.002, y: 0.025, z: 0.025 },
      0.07,
      0.1,
    );
    // The stop slides along the floor through the narrow fixed-wall slot.
    const stopRotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(y, x, z.clone().negate()),
    );
    this.stop = new MeterGate(
      world,
      cornerPoint(frame, 0.21, side * 0.402, 0.035),
      stopRotation,
      { x: 0.025, y: 0.03, z: 0.003 },
      0.05,
      0.2,
    );
    this.gate = new MeterGate(
      world,
      cornerPoint(frame, 0.265, side * 0.353, 0.035),
      q,
      { x: 0.003, y: 0.025, z: 0.024 },
      0.07,
      0.1,
    );
    this.ballStart = cornerPoint(frame, 0.285, side * 0.35, 0.0235);
    const target = feed.ballStart;
    const start = new THREE.Vector3(
      this.ballStart.x,
      this.ballStart.y,
      this.ballStart.z,
    );
    const forward = new THREE.Vector3(target.x, target.y, target.z).sub(start);
    this.pusher = new ServicePusherLab(
      world,
      start.addScaledVector(y, 0.0065),
      forward,
      y,
      0.105,
    );
  }
}
