import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { cornerFrame, cornerPoint } from "../table/corners";
import { MeterGate } from "./meter-gate";
import { PocketPusher } from "./pocket-pusher";

/** Experimental lateral feed for a ShooterLane constructed with feedOpening. */
export class ShooterFeedLab {
  readonly gate: MeterGate;
  readonly pusher: PocketPusher;
  readonly fixed: RAPIER.Collider[] = [];
  readonly ballStart: { x: number; y: number; z: number };
  private owner: object | null = null;
  private ownerKind: "feed" | "service" | null = null;
  get reservationKind(): "feed" | "service" | null {
    return this.ownerKind;
  }
  isOwnedBy(owner: object): boolean {
    return this.owner === owner;
  }
  claim(owner: object, kind: "feed" | "service"): boolean {
    if (this.owner && this.owner !== owner) return false;
    if (this.owner === owner && this.ownerKind !== kind) return false;
    this.owner = owner;
    this.ownerKind = kind;
    return true;
  }
  release(owner: object): void {
    if (this.owner !== owner) throw new Error("Feed reservation mismatch");
    this.owner = null;
    this.ownerKind = null;
  }
  constructor(
    readonly world: RAPIER.World,
    readonly player: PlayerId,
    options: { lowerWallEnd?: number; outerCurb?: boolean } = {},
  ) {
    if (
      options.lowerWallEnd !== undefined &&
      (!Number.isFinite(options.lowerWallEnd) ||
        options.lowerWallEnd < 0.38 ||
        options.lowerWallEnd > 0.425)
    )
      throw new RangeError("Invalid experimental feeder wall end");
    const outerCurb = options.outerCurb ?? options.lowerWallEnd === 0.395;
    if (outerCurb && options.lowerWallEnd !== 0.395)
      throw new RangeError("The experimental curb requires the 0.395 m wall");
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
    if (options.lowerWallEnd === undefined)
      fixed(0.175, 0.3585, 0.025, 0.005, 0.025, 0.0665);
    else
      fixed(
        0.175,
        (0.292 + options.lowerWallEnd) / 2,
        0.025,
        0.005,
        0.025,
        (options.lowerWallEnd - 0.292) / 2,
      );
    if (options.lowerWallEnd === undefined)
      fixed(0.245, 0.3585, 0.025, 0.005, 0.025, 0.0665);
    else fixed(0.245, 0.3585, 0.025, 0.005, 0.025, 0.0665);
    // A hood hides the timed under-apron handoff; the striker parks beyond its
    // outer edge and moves underneath it. This remains a laboratory cover.
    fixed(0.21, 0.365, 0.065, 0.035, 0.003, 0.035);
    // The sliding gate only occupies the lower aperture. A separate fixed
    // upper shield blocks airborne traffic while leaving a slot underneath for
    // the ball and striker; it is offset so the gate can rise beside it.
    fixed(0.21, 0.32, 0.2035, 0.055, 0.1485, 0.005);
    // Close the outer end of the staging pocket so a ball sliding along the
    // lower wall cannot slip out past the wall end.
    // Opt-in retention scout for the shortened wall. It is below the
    // striker and inboard of the service stop; it is not release geometry.
    if (outerCurb) fixed(0.2145, 0.397, 0.01075, 0.0245, 0.00075, 0.001);
    this.gate = new MeterGate(
      world,
      cornerPoint(frame, 0.21, side * 0.292, 0.035),
      q,
      { x: 0.03, y: 0.025, z: 0.005 },
      0.07,
      0.1,
    );
    // The approach slopes toward the lower guide, so stage the striker on
    // that guide's resting-ball line rather than the geometric center.
    this.ballStart = cornerPoint(frame, 0.194, side * 0.38, 0.0235);
    const holding = cornerPoint(frame, 0.194, side * 0.38, 0.03);
    this.pusher = new PocketPusher(
      world,
      holding,
      { x: -side * frame.right.x, z: -side * frame.right.z },
      1,
      {
        parkAbove: true,
        halfWidth: 0.012,
        stroke: 0.12,
        driveSpeed: 0.5,
      },
    );
  }
}
