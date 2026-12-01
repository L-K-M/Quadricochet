import RAPIER from "@dimforge/rapier3d-compat";
import { DirectionalPusher } from "./directional-pusher";
import { MeterGate } from "./meter-gate";
import { CenteringJaws } from "./centering-jaws";
import { JointCenteringJawsLab } from "./joint-centering-jaws-lab";
import { ForkDivider } from "./fork-divider";
import * as THREE from "three";
import { PlanarFrame } from "./planar-frame";

export interface ForkGeometry {
  split: number;
  end: number;
  exit: number;
  splitWidth: number;
  endWidth: number;
  exitLimit: number;
}
export const STANDARD_FORK: Readonly<ForkGeometry> = Object.freeze({
  split: 0.25,
  end: 0.55,
  exit: 0.45,
  splitWidth: 0.2,
  endWidth: 0.15,
  exitLimit: 0.155,
});
export const COMPACT_FORK: Readonly<ForkGeometry> = Object.freeze({
  split: 0.12,
  end: 0.25,
  exit: 0.2,
  splitWidth: 0.1,
  endWidth: 0.06,
  exitLimit: 0.06,
});

/** Isolated, metered fork experiment; not connected to the playable table. */
export class ForkLab {
  private lease: {
    kind: "feeder" | "fork";
    id: string;
    ready: boolean;
  } | null = null;
  readonly striker: DirectionalPusher;
  readonly upstream: MeterGate;
  readonly rear: MeterGate;
  readonly staging: MeterGate;
  readonly outlet: MeterGate;
  readonly jaws: CenteringJaws | JointCenteringJawsLab;
  readonly divider: ForkDivider;
  readonly geometry: Readonly<ForkGeometry>;
  readonly floor: RAPIER.Collider;
  constructor(
    readonly world: RAPIER.World,
    readonly slope = 0,
    readonly frame = new PlanarFrame(),
    geometry: Readonly<ForkGeometry> = STANDARD_FORK,
    dividerInitiallyOpen = false,
    jointJawsExperiment = false,
  ) {
    // This pocket retains a ball only when the route is level or descends in
    // its forward direction. Reverse the placement frame, not the slope.
    if (!Number.isFinite(slope) || slope < 0 || slope > 0.15)
      throw new RangeError("Invalid fork slope");
    if (
      !Object.values(geometry).every(Number.isFinite) ||
      geometry.split < 0.1 ||
      geometry.end <= geometry.split ||
      geometry.exit <= geometry.split ||
      geometry.exit >= geometry.end ||
      geometry.splitWidth < 0.06 ||
      geometry.endWidth < 0.06 ||
      geometry.exitLimit <= 0.03
    )
      throw new RangeError("Invalid fork geometry");
    this.geometry = Object.freeze({ ...geometry });
    const sine = Math.sin(slope),
      cosine = Math.cos(slope);
    const normal = new THREE.Vector3(sine, cosine, 0);
    const floorRotation = {
      x: 0,
      y: 0,
      z: -Math.sin(slope / 2),
      w: Math.cos(slope / 2),
    };
    const compact = geometry.split < 0.2;
    const floorStart = compact ? -0.45 : -0.65;
    const floorEnd = compact ? geometry.end : 0.65;
    const floorSegment = (start: number, end: number, width: number) => {
      const middle = (end + start) / 2;
      const center = frame.toWorld({
        x: middle - 0.003 * sine,
        y: this.floorHeight(middle) - 0.003 * cosine,
        z: 0,
      });
      return world.createCollider(
        RAPIER.ColliderDesc.cuboid((end - start) / (2 * cosine), 0.003, width)
          .setTranslation(center.x, center.y, center.z)
          .setRotation(frame.rotationToWorld(floorRotation))
          .setFriction(0.02),
      );
    };
    if (compact) {
      // A single tapered solid keeps the narrow approach clear of the
      // cabinet corner without introducing a collider seam under fast balls.
      const vertices: number[] = [];
      const endWidth = Math.max(geometry.splitWidth, geometry.endWidth) + 0.012;
      for (const [x, width] of [
        [floorStart, 0.04],
        [floorEnd, endWidth],
      ])
        for (const side of [-1, 1])
          for (const depth of [0, 0.006]) {
            const point = frame.toWorld({
              x: x - depth * sine,
              y: this.floorHeight(x) - depth * cosine,
              z: side * width,
            });
            vertices.push(point.x, point.y, point.z);
          }
      const floor = RAPIER.ColliderDesc.convexHull(new Float32Array(vertices));
      if (!floor) throw new Error("Unable to build compact fork floor");
      this.floor = world.createCollider(floor.setFriction(0.02));
    } else this.floor = floorSegment(floorStart, floorEnd, 0.3);
    const wall = (
      x1: number,
      z1: number,
      x2: number,
      z2: number,
      halfThickness = 0.003,
    ) => {
      const first = new THREE.Vector3(x1, this.floorHeight(x1), z1);
      const last = new THREE.Vector3(x2, this.floorHeight(x2), z2);
      const axis = last.clone().sub(first),
        length = axis.length();
      axis.normalize();
      const lateral = new THREE.Vector3()
        .crossVectors(axis, normal)
        .normalize();
      const rotation = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(axis, normal, lateral),
      );
      const center = first
        .add(last)
        .multiplyScalar(0.5)
        .addScaledVector(normal, 0.05);
      const worldCenter = frame.toWorld(center);
      return world.createCollider(
        RAPIER.ColliderDesc.cuboid(length / 2, 0.05, halfThickness)
          .setTranslation(worldCenter.x, worldCenter.y, worldCenter.z)
          .setRotation(frame.rotationToWorld(rotation))
          .setFriction(0.02)
          .setRestitution(0.3),
      );
    };
    for (const side of [-1, 1]) {
      wall(floorStart, side * 0.025, -0.123, side * 0.025);
      // Retain lateral containment while the centering jaws are lifted.
      wall(-0.123, side * 0.032, -0.07, side * 0.032);
      wall(-0.07, side * 0.0303, geometry.split, side * geometry.splitWidth);
      wall(
        geometry.split,
        side * geometry.splitWidth,
        geometry.end,
        side * geometry.endWidth,
      );
    }
    wall(geometry.split + 0.01, 0, geometry.end, 0);
    this.jaws = jointJawsExperiment
      ? new JointCenteringJawsLab(world, slope, frame)
      : new CenteringJaws(world, slope, frame);
    const gate = (x: number) =>
      new MeterGate(
        world,
        frame.toWorld({
          x: x + sine * 0.055,
          y: this.floorHeight(x) + cosine * 0.055,
          z: 0,
        }),
        frame.rotationToWorld(floorRotation),
        { x: 0.004, y: 0.05, z: 0.021 },
        0.06,
        0.1,
      );
    // The rear gate separates the laboratory feed from its staging pocket.
    this.rear = gate(-0.35);
    this.staging = gate(-0.21);
    this.upstream = gate(-0.15);
    this.outlet = gate(-0.045);
    this.divider = new ForkDivider(
      world,
      slope,
      frame,
      geometry.split,
      geometry.split,
      geometry.split < 0.2 ? 0.32 : 0.08,
      dividerInitiallyOpen,
    );
    this.striker = new DirectionalPusher(
      world,
      {
        x: -0.0625,
        y: this.floorHeight(-0.0625) + 0.02,
        z: 0,
      },
      frame,
      2.8,
    );
  }
  floorHeight(x: number): number {
    return -Math.tan(this.slope) * x;
  }
  claimFeeder(id: string): void {
    if (this.lease) throw new Error("Fork pocket is already reserved");
    this.lease = { kind: "feeder", id, ready: false };
  }
  markFeedReady(id: string): void {
    if (this.lease?.kind !== "feeder" || this.lease.id !== id)
      throw new Error("Feed lease mismatch");
    this.lease.ready = true;
  }
  claimFork(id: string): void {
    if (
      this.lease &&
      !(
        this.lease.kind === "feeder" &&
        this.lease.ready &&
        this.lease.id === id
      )
    )
      throw new Error("Fork pocket is already reserved");
    this.lease = { kind: "fork", id, ready: false };
  }
  releaseFork(id: string): void {
    if (this.lease?.kind !== "fork" || this.lease.id !== id)
      throw new Error("Fork lease mismatch");
    this.lease = null;
  }
  get pocketBusy(): boolean {
    return this.lease !== null;
  }
}
