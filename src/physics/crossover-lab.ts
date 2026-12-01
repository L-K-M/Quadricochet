import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { buildTrack, type TrackPart } from "./track";
import { buildCurvedTrack, curvedTrackCover } from "./curved-track";
import { MeterGate, type BallSweep } from "./meter-gate";
import { PocketPusher } from "./pocket-pusher";
import { crossesDeck } from "./crossover-envelope";
import { sweptBox } from "./swept-box";

/** Equal-height crossover geometry experiment. It is not installed in the game. */
export class CrossoverLab {
  readonly deckCollider: RAPIER.Collider;
  readonly inlets: MeterGate[] = [];
  readonly outlets: MeterGate[] = [];
  readonly entrances: { x: number; y: number; z: number }[] = [];
  readonly inletFloors: RAPIER.Collider[] = [];
  readonly inletTracks: { collider: RAPIER.Collider }[][] = [];
  readonly outletTracks: TrackPart[][] = [];
  readonly pocketPushers: PocketPusher[] = [];
  private readonly guides: RAPIER.RigidBody[] = [];
  private guideStart: {
    position: THREE.Vector3;
    rotation: THREE.Quaternion;
  }[] = [];
  private guideTarget: {
    position: THREE.Vector3;
    rotation: THREE.Quaternion;
  }[] = [];
  private guideStowedStart: {
    position: THREE.Vector3;
    rotation: THREE.Quaternion;
  }[] = [];
  private guideStowedTarget: {
    position: THREE.Vector3;
    rotation: THREE.Quaternion;
  }[] = [];
  private guideRoute = 0;
  private readonly guideIntercept: number;
  private readonly guideOffset: number;
  private nextGuideRoute = 0;
  private guideProgress = 3;
  private pendingGuide: {
    progress: number;
    poses: { position: THREE.Vector3; rotation: THREE.Quaternion }[];
  } | null = null;
  constructor(
    world: RAPIER.World,
    options: {
      guideIntercept?: number;
      guideOffset?: number;
      driveSpeed?: number;
      /** Isolated direction experiment; gameplay does not use this laboratory. */
      pusherSlope?: number;
      stroke?: number;
      inletStartHeight?: number;
      continuousInlets?: boolean;
      inletCoverFraction?: number;
    } = {},
  ) {
    if (
      !Number.isFinite(options.pusherSlope ?? 1) ||
      (options.pusherSlope ?? 1) < 0.8 ||
      (options.pusherSlope ?? 1) > 1.2
    )
      throw new RangeError("Invalid pusher slope");
    if (
      options.inletCoverFraction !== undefined &&
      (!options.continuousInlets ||
        !Number.isFinite(options.inletCoverFraction) ||
        options.inletCoverFraction < 0 ||
        options.inletCoverFraction > 1)
    )
      throw new RangeError("Invalid continuous inlet cover fraction");
    if (options.continuousInlets && options.inletStartHeight !== undefined)
      throw new RangeError(
        "Continuous inlet height is fixed by its welded geometry",
      );
    this.guideIntercept = options.guideIntercept ?? 0.052;
    this.guideOffset = options.guideOffset ?? 0.028;
    if (
      !Number.isFinite(this.guideIntercept) ||
      this.guideIntercept <= 0 ||
      this.guideIntercept > 0.065
    )
      throw new RangeError("Invalid guide intercept");
    if (
      !Number.isFinite(this.guideOffset) ||
      this.guideOffset < 0.024 ||
      this.guideOffset > 0.04
    )
      throw new RangeError("Invalid guide offset");
    const deck = 0.22;
    if (options.continuousInlets) {
      const vertices: number[] = [];
      for (const z of [-0.22, 0.22])
        for (const x of [-0.17, -0.15, 0.15, 0.17])
          vertices.push(x, deck - Math.max(0, Math.abs(x) - 0.15), z);
      const indices: number[] = [];
      for (let x = 0; x < 3; x++)
        indices.push(x, x + 4, x + 1, x + 1, x + 4, x + 5);
      this.deckCollider = world.createCollider(
        RAPIER.ColliderDesc.trimesh(
          new Float32Array(vertices),
          new Uint32Array(indices),
          RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
        ).setFriction(0.05),
      );
    } else
      this.deckCollider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.15, 0.003, 0.22)
          .setTranslation(0, deck - 0.003, 0)
          .setFriction(0.05),
      );
    for (const z of [-0.225, 0.225])
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.155, 0.025, 0.005).setTranslation(
          0,
          deck + 0.025,
          z,
        ),
      );
    for (const x of [-0.155, 0.155])
      for (const [z, half] of [
        [-0.15, 0.01],
        // Keep the paired inlet mouths physically sealed while leaving
        // clearance for a driven ball entering diagonally past the central
        // divider. The remaining slot to each gate is narrower than a ball.
        [0, options.continuousInlets ? 0.071 : 0.077],
        [0.15, 0.01],
      ])
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(
            0.005,
            options.continuousInlets && z === 0 ? 0.115 : 0.025,
            half,
          ).setTranslation(
            x,
            options.continuousInlets && z === 0 ? 0.335 : deck + 0.025,
            z,
          ),
        );
    for (const player of [1, 2, 3, 4] as PlayerId[]) {
      const sx = player === 1 || player === 4 ? -1 : 1;
      const sz = player === 1 || player === 2 ? -1 : 1;
      const inbound = { x: sx * 0.15, y: deck, z: sz * 0.11 };
      const outbound = { x: sx * 0.15, y: deck, z: sz * 0.19 };
      if (options.continuousInlets)
        for (const z of [0.11, 0.19])
          world.createCollider(
            RAPIER.ColliderDesc.cuboid(0.003, 0.0625, 0.039).setTranslation(
              sx * 0.17,
              0.3875,
              sz * z,
            ),
          );
      const start = {
        x: sx * 0.3,
        y: options.inletStartHeight ?? (options.continuousInlets ? 0.24 : 0.25),
        z: sz * 0.26,
      };
      if (!Number.isFinite(start.y) || start.y < deck || start.y > 0.3)
        throw new RangeError("Invalid crossover inlet height");
      const end = { x: sx * 0.3, y: 0.19, z: sz * 0.34 };
      this.entrances.push(
        options.continuousInlets
          ? { x: sx * 0.3, y: 0.240826, z: sz * 0.254728 }
          : start,
      );
      let track: { collider: RAPIER.Collider }[];
      if (options.continuousInlets) {
        const bezier = new THREE.CubicBezierCurve3(
          new THREE.Vector3(
            sx * 0.45,
            0.26 - Math.tan(Math.PI / 60) * 0.25,
            sz * 0.32,
          ),
          new THREE.Vector3(sx * 0.405, 0.24454, sz * 0.32),
          new THREE.Vector3(sx * 0.385, 0.2438, sz * 0.33),
          new THREE.Vector3(sx * 0.345, 0.243, sz * 0.295),
        );
        const path = [
          ...bezier.getPoints(8),
          new THREE.Vector3(sx * 0.225, 0.235, sz * 0.185),
          new THREE.Vector3(sx * 0.175, 0.225, sz * 0.135),
        ];
        const curved = buildCurvedTrack(
            world,
            path,
            0.05,
            0.08,
            options.inletCoverFraction ?? 0.85,
            0.054,
          ),
          cover = curvedTrackCover(curved);
        track = [
          { collider: curved },
          ...(cover ? [{ collider: cover }] : []),
          ...buildTrack(world, [path[path.length - 1], inbound], 0.05, 0.08),
        ];
      } else track = buildTrack(world, [start, inbound], 0.05, 0.08);
      this.inletTracks.push(track);
      this.inletFloors.push(track[0].collider);
      this.pocketPushers.push(
        new PocketPusher(
          world,
          {
            x: sx * 0.16845,
            y: 0.25,
            z: sz * 0.112,
          },
          { x: -sx, z: -sz * (options.pusherSlope ?? 1) },
          (sx * sz) as -1 | 1,
          {
            parkAbove: true,
            halfWidth: 0.012,
            stroke: options.stroke ?? 0.06,
            driveSpeed: options.driveSpeed ?? 2.8,
          },
        ),
      );
      this.outletTracks.push(buildTrack(world, [outbound, end], 0.05, 0.08));
      const makeGate = (point: typeof inbound) =>
        new MeterGate(
          world,
          { x: point.x, y: deck + 0.055, z: point.z },
          { x: 0, y: 0, z: 0, w: 1 },
          { x: 0.005, y: 0.05, z: 0.029 },
          0.06,
          0.1,
        );
      this.inlets.push(makeGate(inbound));
      this.outlets.push(makeGate(outbound));
    }
    const initial = this.guidePoses(0, false);
    for (const pose of initial) {
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(pose.position.x, pose.position.y, pose.position.z)
          .setRotation(pose.rotation),
      );
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.14, 0.025, 0.003),
        body,
      );
      this.guides.push(body);
    }
    this.guideStart = initial;
    this.guideTarget = initial;
  }
  get guideReady(): boolean {
    this.syncGuideProgress();
    return this.guideProgress >= 3;
  }
  guidePositions(): { x: number; y: number; z: number }[] {
    return this.guides.map((body) => {
      const p = body.translation();
      return { x: p.x, y: p.y, z: p.z };
    });
  }
  guideColliders(): RAPIER.Collider[] {
    return this.guides.flatMap((body) =>
      Array.from({ length: body.numColliders() }, (_, index) =>
        body.collider(index),
      ),
    );
  }
  private syncGuideProgress(): void {
    if (!this.pendingGuide) return;
    const reached = this.guides.every((body, index) => {
      const p = body.translation(),
        q = body.rotation(),
        target = this.pendingGuide!.poses[index];
      const distance = Math.hypot(
        p.x - target.position.x,
        p.y - target.position.y,
        p.z - target.position.z,
      );
      const dot = Math.abs(
        q.x * target.rotation.x +
          q.y * target.rotation.y +
          q.z * target.rotation.z +
          q.w * target.rotation.w,
      );
      return distance < 1e-5 && dot > 0.99999;
    });
    if (!reached) return;
    this.guideProgress = this.pendingGuide.progress;
    this.pendingGuide = null;
    if (this.guideProgress >= 3) this.guideRoute = this.nextGuideRoute;
  }
  /** Call only while the central deck and the guides' swept envelope are clear. */
  selectGuide(index: number): void {
    if (!Number.isInteger(index) || index < 0 || index > 3 || !this.guideReady)
      throw new Error("Invalid guide selection");
    this.guideStart = this.guides.map((body) => {
      const p = body.translation(),
        q = body.rotation();
      return {
        position: new THREE.Vector3(p.x, p.y, p.z),
        rotation: new THREE.Quaternion(q.x, q.y, q.z, q.w),
      };
    });
    this.guideStowedStart = this.guidePoses(this.guideRoute, true);
    this.guideStowedTarget = this.guidePoses(index, true);
    this.guideTarget = this.guidePoses(index, false);
    this.nextGuideRoute = index;
    this.guideProgress = 0;
  }
  stepGuide(dt: number, balls: readonly BallSweep[]): boolean {
    for (const body of this.guides) {
      body.setNextKinematicTranslation(body.translation());
      body.setNextKinematicRotation(body.rotation());
    }
    if (!Number.isFinite(dt) || dt <= 0 || dt > 1 / 480 + 1e-8)
      throw new RangeError("Invalid timestep");
    if (this.guideReady) return false;
    this.pendingGuide = null;
    const occupied = balls.some(({ from, to, radius }) => {
      if (
        ![from.x, from.y, from.z, to.x, to.y, to.z, radius].every(
          Number.isFinite,
        ) ||
        radius <= 0
      )
        throw new RangeError("Invalid ball sweep");
      return (
        crossesDeck({ from, to, radius }) ||
        sweptBox(
          { from, to, radius },
          { x: -0.2, y: 0.34, z: -0.25 },
          { x: 0.2, y: 0.415, z: 0.25 },
        )
      );
    });
    if (occupied) {
      for (const body of this.guides) {
        body.setNextKinematicTranslation(body.translation());
        body.setNextKinematicRotation(body.rotation());
      }
      return true;
    }
    // Never cut a corner between lift, rotation and lowering waypoints.
    const waypoint = Math.min(3, Math.floor(this.guideProgress + 1e-9) + 1);
    const progress = Math.min(waypoint, this.guideProgress + dt / 0.1);
    const poses: { position: THREE.Vector3; rotation: THREE.Quaternion }[] = [];
    this.guides.forEach((body, i) => {
      const [start, end, fraction] =
        progress <= 1
          ? ([this.guideStart[i], this.guideStowedStart[i], progress] as const)
          : progress <= 2
            ? ([
                this.guideStowedStart[i],
                this.guideStowedTarget[i],
                progress - 1,
              ] as const)
            : ([
                this.guideStowedTarget[i],
                this.guideTarget[i],
                progress - 2,
              ] as const);
      const position = start.position.clone().lerp(end.position, fraction);
      const rotation = start.rotation.clone().slerp(end.rotation, fraction);
      poses.push({ position, rotation });
      body.setNextKinematicTranslation(position);
      body.setNextKinematicRotation(rotation);
    });
    this.pendingGuide = { progress, poses };
    return false;
  }
  private guidePoses(
    index: number,
    stowed: boolean,
  ): { position: THREE.Vector3; rotation: THREE.Quaternion }[] {
    const slope = index === 0 || index === 2 ? 1 : -1;
    const intercept = index < 2 ? this.guideIntercept : -this.guideIntercept;
    const lateral = new THREE.Vector3(-slope, 0, 1).normalize();
    const rotation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      -Math.atan(slope),
    );
    return [-this.guideOffset, this.guideOffset].map((offset) => ({
      position: new THREE.Vector3(
        0,
        stowed ? 0.39 : 0.2455,
        intercept,
      ).addScaledVector(lateral, offset),
      rotation: rotation.clone(),
    }));
  }
}
