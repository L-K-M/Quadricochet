import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { crownHeight } from "../table/crown";
import type { RampSection } from "./return-ramp";
import { sweptSwitch, type SwitchPlane, type Vec3 } from "./swept-switch";

/**
 * The lock lane: a short elevated chute beside each return ramp's return
 * leg, inside its hairpin. A flap in a gap of the return's inner wall
 * steers a ball into it; two pop-up stops hold up to two balls; dropping a
 * stop lets its ball roll on down the lane and out over a flush lip onto
 * the playfield, so a lock ejects under gravity alone.
 *
 *   return leg ───────────────┐ flap hinge
 *   ══════════ gap ══════════╗║═════════════ inner wall ═══════════
 *   lock lane   ○→   │B│ ○→ │A│ ─────────────→ lip (playfield)
 *   ─────────────────────────────────────────── far wall ─────────
 */
export const LOCK_LANE = Object.freeze({
  /** Length of the opening in the return's inner wall, closed by the flap. */
  gapLength: 0.075,
  laneWidth: 0.032,
  /** Lane length along its straight far wall, from the gap to its lip. */
  length: 0.22,
  /** Length over which the lane widens from its pointed upstream nose. */
  noseLength: 0.06,
  /** Step down from the return floor into the lane at the gap's start. */
  drop: 0.002,
  wallHeight: 0.04,
  /** Flap swing into the return channel when steering into the lane. */
  flapAngle: (40 * Math.PI) / 180,
  flapHeight: 0.035,
  flapHalfThickness: 0.002,
  /** Flap travel time between its two positions. */
  flapSeconds: 0.1,
  /** Lane distance of the front stop's center; the rear stop holds a second ball behind the first. */
  stopA: 0.165,
  stopSpacing: 0.036,
  stopHalfThickness: 0.002,
  /**
   * Stop top above the lane floor when raised, and below it when dropped.
   * The deep sink takes the stop's bounds clear of a held ball; see `step`.
   */
  stopRise: 0.022,
  stopSink: 0.05,
  stopSpeed: 1.5,
});

/** Lane floor and wall reach this far below the crown so no ball slips under. */
const FOOTING = 0.004;
const BALL_RADIUS = 0.0135;
/** Gap under the flap; the eased return floor bows above its straight chord. */
const FLAP_CLEARANCE = 0.003;
/** Side clearance of a stop post to the lane's walls. */
const POST_CLEARANCE = 0.002;

export interface LockLaneSection {
  /** Lane distance along its near edge from the gap's start. */
  readonly d: number;
  readonly near: { x: number; z: number };
  readonly far: { x: number; z: number };
  readonly yNear: number;
  readonly yFar: number;
  /** Unit direction of travel along the lane. */
  readonly along: { x: number; z: number };
  /** Unit direction from the near edge across to the far wall. */
  readonly across: { x: number; z: number };
}

export interface LockLaneLayout {
  /** Return sections whose inner wall is left open for the flap. */
  readonly gapFrom: number;
  readonly gapTo: number;
  /** Which side of travel (+1 left, -1 right) faces the hairpin's inside. */
  readonly side: 1 | -1;
  readonly sections: readonly LockLaneSection[];
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Lay out one corner's lock lane beside its return ramp's sections. The
 * lane's near edge is the return's inner wall and it keeps its width as the
 * return bends, so its far wall runs parallel to that wall.
 */
export function lockLaneLayout(
  ramp: readonly RampSection[],
  rampWidth: number,
): LockLaneLayout {
  const start = ramp.findIndex((s) => s.stage === "return");
  if (start < 1) throw new Error("Return ramp has no return leg");
  const first = ramp[start];
  // The hairpin's inside faces the approach leg.
  const approach = ramp.filter((s) => s.stage === "approach");
  const middle = approach[Math.floor(approach.length / 2)];
  const side: 1 | -1 =
    (middle.x - first.x) * first.tz - (middle.z - first.z) * first.tx > 0
      ? 1
      : -1;
  const acrossOf = (s: RampSection) => ({ x: side * s.tz, z: -side * s.tx });
  const edge = (s: RampSection) => {
    const a = acrossOf(s);
    return { x: s.x + a.x * (rampWidth / 2), z: s.z + a.z * (rampWidth / 2) };
  };
  const raw: {
    d: number;
    near: { x: number; z: number };
    along: { x: number; z: number };
    across: { x: number; z: number };
  }[] = [];
  let gapTo = -1;
  for (let i = start; i < ramp.length; i++) {
    const near = edge(ramp[i]),
      along = { x: ramp[i].tx, z: ramp[i].tz },
      across = acrossOf(ramp[i]);
    const previous = raw[raw.length - 1];
    const d = previous
      ? previous.d +
        Math.hypot(near.x - previous.near.x, near.z - previous.near.z)
      : 0;
    if (gapTo < 0 && d >= LOCK_LANE.gapLength) gapTo = i;
    if (d >= LOCK_LANE.length) {
      const k = (LOCK_LANE.length - previous.d) / (d - previous.d);
      const mix = (p: number, q: number) => p + (q - p) * k;
      raw.push({
        d: LOCK_LANE.length,
        near: {
          x: mix(previous.near.x, near.x),
          z: mix(previous.near.z, near.z),
        },
        along,
        across,
      });
      break;
    }
    raw.push({ d, near, along, across });
  }
  if (raw[raw.length - 1].d < LOCK_LANE.length || gapTo < 0)
    throw new Error("Return leg is shorter than the lock lane");
  // The lane's nose tapers from the return's wall, so a ball rolling along
  // the outside of the return glances off it instead of stopping square.
  const widthAt = (d: number) =>
    LOCK_LANE.laneWidth *
    (d < LOCK_LANE.noseLength
      ? Math.max(0.05, smooth(d / LOCK_LANE.noseLength))
      : 1);
  const farOf = (r: (typeof raw)[number]) => ({
    x: r.near.x + r.across.x * widthAt(r.d),
    z: r.near.z + r.across.z * widthAt(r.d),
  });
  const end = raw[raw.length - 1],
    endFar = farOf(end);
  const startY = first.y - LOCK_LANE.drop,
    endNearY = crownHeight(end.near.x, end.near.z) - 0.0005,
    endFarY = crownHeight(endFar.x, endFar.z) - 0.0005;
  const sections = raw.map((r) => {
    const t = smooth(r.d / LOCK_LANE.length);
    return {
      ...r,
      far: farOf(r),
      yNear: startY + (endNearY - startY) * t,
      yFar: startY + (endFarY - startY) * t,
    };
  });
  return { gapFrom: start, gapTo, side, sections };
}

/** The lane section at a lane distance, interpolated. */
export function laneSectionAt(
  layout: LockLaneLayout,
  d: number,
): LockLaneSection {
  const sections = layout.sections;
  let i = 1;
  while (i < sections.length - 1 && sections[i].d < d) i++;
  const a = sections[i - 1],
    b = sections[i],
    k = Math.max(0, Math.min(1, (d - a.d) / (b.d - a.d)));
  const mix = (p: number, q: number) => p + (q - p) * k;
  const unit = (x: number, z: number) => {
    const l = Math.hypot(x, z);
    return { x: x / l, z: z / l };
  };
  return {
    d,
    near: { x: mix(a.near.x, b.near.x), z: mix(a.near.z, b.near.z) },
    far: { x: mix(a.far.x, b.far.x), z: mix(a.far.z, b.far.z) },
    yNear: mix(a.yNear, b.yNear),
    yFar: mix(a.yFar, b.yFar),
    along: unit(mix(a.along.x, b.along.x), mix(a.along.z, b.along.z)),
    across: unit(mix(a.across.x, b.across.x), mix(a.across.z, b.across.z)),
  };
}

export type LockStop = "front" | "rear";

interface Post {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  /** Center height when raised; dropped is lower by rise + sink. */
  readonly raisedY: number;
  readonly x: number;
  readonly z: number;
  readonly along: { x: number; z: number };
  up: boolean;
}

export interface LockBall {
  readonly id: string;
  readonly body: RAPIER.RigidBody;
}

/**
 * The lock lane's colliders and actuators. Control decisions belong to the
 * caller; this class moves the flap and stops only when their swept volumes
 * are clear of balls, and reports where balls are in the lane.
 */
export class RampLockHardware {
  readonly lane: RAPIER.Collider;
  readonly vertices: Float32Array;
  readonly indices: Uint32Array;
  readonly flap: { body: RAPIER.RigidBody; collider: RAPIER.Collider };
  private readonly posts: Record<LockStop, Post>;
  private readonly hinge: THREE.Vector3;
  /** Closed flap direction from the hinge to its free end. */
  private readonly closedArm: THREE.Vector3;
  private flapOpenness = 0;
  private flapRequested = false;
  private readonly entrySwitch: SwitchPlane;
  private readonly lipSwitch: SwitchPlane;
  constructor(
    world: RAPIER.World,
    readonly layout: LockLaneLayout,
    ramp: readonly RampSection[],
    rampWidth: number,
  ) {
    const { sections } = layout;
    const across = sections[0].across;
    const vertices: number[] = [],
      indices: number[] = [];
    for (const s of sections) {
      const nearFoot = crownHeight(s.near.x, s.near.z) - FOOTING,
        farFoot = crownHeight(s.far.x, s.far.z) - FOOTING;
      // Per section: near floor, far floor, far wall top, far foot, near foot.
      vertices.push(s.near.x, s.yNear, s.near.z);
      vertices.push(s.far.x, s.yFar, s.far.z);
      vertices.push(s.far.x, s.yFar + LOCK_LANE.wallHeight, s.far.z);
      vertices.push(s.far.x, Math.min(s.yFar, farFoot), s.far.z);
      vertices.push(s.near.x, Math.min(s.yNear, nearFoot), s.near.z);
    }
    for (let i = 0; i + 1 < sections.length; i++) {
      const a = i * 5,
        b = a + 5;
      indices.push(a, b, a + 1, a + 1, b, b + 1); // floor
      indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); // far wall
      indices.push(a + 3, a + 1, b + 3, b + 3, a + 1, b + 1); // far skirt
      indices.push(a + 4, b + 4, a, a, b + 4, b); // near skirt
      indices.push(a + 4, a + 3, b + 4, b + 4, a + 3, b + 3); // underside
    }
    // Upstream cap: closes the lane's start from its foot to the wall top.
    const capBase = vertices.length / 3,
      s0 = sections[0];
    vertices.push(s0.near.x, s0.yNear + LOCK_LANE.wallHeight, s0.near.z);
    indices.push(4, 3, 0, 0, 3, 1, 0, 1, capBase, capBase, 1, 2);
    this.vertices = new Float32Array(vertices);
    this.indices = new Uint32Array(indices);
    this.lane = world.createCollider(
      RAPIER.ColliderDesc.trimesh(
        this.vertices,
        this.indices,
        RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
      ).setFriction(0.1),
    );

    // The flap hangs on the return's inner wall line at the gap's
    // downstream end and, closed, stands in for the missing wall.
    // Its channel face lies on the wall line, so a ball rolling along the
    // inner wall meets no step at the flap's free end.
    const inset = rampWidth / 2 + LOCK_LANE.flapHalfThickness + 0.0005;
    const edge = (s: RampSection) =>
      new THREE.Vector3(
        s.x + across.x * inset,
        s.y + FLAP_CLEARANCE,
        s.z + across.z * inset,
      );
    this.hinge = edge(ramp[layout.gapTo]);
    this.closedArm = edge(ramp[layout.gapFrom]).sub(this.hinge);
    this.flap = (() => {
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased(),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(
          this.closedArm.length() / 2,
          LOCK_LANE.flapHeight / 2,
          LOCK_LANE.flapHalfThickness,
        ).setFriction(0.1),
        body,
      );
      return { body, collider };
    })();
    const pose = this.flapPose(0);
    this.flap.body.setTranslation(pose.position, false);
    this.flap.body.setRotation(pose.rotation, false);

    const post = (d: number): Post => {
      const s = laneSectionAt(layout, d);
      const x = (s.near.x + s.far.x) / 2,
        z = (s.near.z + s.far.z) / 2,
        floor = Math.max(s.yNear, s.yFar),
        width = Math.hypot(s.far.x - s.near.x, s.far.z - s.near.z);
      const height = LOCK_LANE.stopRise + LOCK_LANE.stopSink + 0.01;
      const raisedY = floor + LOCK_LANE.stopRise - height / 2;
      const yaw = Math.atan2(-s.along.z, s.along.x);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(
            x,
            raisedY - LOCK_LANE.stopRise - LOCK_LANE.stopSink,
            z,
          )
          .setRotation({
            x: 0,
            y: Math.sin(yaw / 2),
            z: 0,
            w: Math.cos(yaw / 2),
          }),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(
          LOCK_LANE.stopHalfThickness,
          height / 2,
          width / 2 - POST_CLEARANCE,
        ).setFriction(0.1),
        body,
      );
      return { body, collider, raisedY, x, z, along: s.along, up: false };
    };
    this.posts = {
      front: post(LOCK_LANE.stopA),
      rear: post(LOCK_LANE.stopA - LOCK_LANE.stopSpacing),
    };
    this.entrySwitch = this.laneSwitch(LOCK_LANE.gapLength + 0.012);
    this.lipSwitch = this.laneSwitch(LOCK_LANE.length - 0.02);
  }

  private laneSwitch(d: number): SwitchPlane {
    const s = laneSectionAt(this.layout, d);
    const width = Math.hypot(s.far.x - s.near.x, s.far.z - s.near.z);
    return {
      center: {
        x: (s.near.x + s.far.x) / 2,
        y: (s.yNear + s.yFar) / 2 + BALL_RADIUS,
        z: (s.near.z + s.far.z) / 2,
      },
      normal: { x: s.along.x, y: 0, z: s.along.z },
      horizontal: { x: s.across.x, y: 0, z: s.across.z },
      vertical: { x: 0, y: 1, z: 0 },
      halfWidth: width / 2,
      halfHeight: 0.02,
      direction: 1,
    };
  }

  private flapPose(openness: number): {
    position: THREE.Vector3;
    rotation: THREE.Quaternion;
  } {
    // Swing the free end about a vertical axis through the hinge, away from
    // the lane and into the return channel.
    const angle = this.layout.side * LOCK_LANE.flapAngle * openness;
    const arm = this.closedArm
      .clone()
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    const x = arm.clone().normalize(),
      z = new THREE.Vector3()
        .crossVectors(x, new THREE.Vector3(0, 1, 0))
        .normalize(),
      y = new THREE.Vector3().crossVectors(z, x);
    const rotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    const position = this.hinge
      .clone()
      .addScaledVector(arm, 0.5)
      .addScaledVector(y, LOCK_LANE.flapHeight / 2);
    return { position, rotation };
  }

  /** Every collider of the lane, flap and stops. */
  get colliders(): RAPIER.Collider[] {
    return [this.lane, ...this.movingColliders];
  }
  /** The flap and the two stops, whose poses change during play. */
  get movingColliders(): RAPIER.Collider[] {
    return [
      this.flap.collider,
      this.posts.front.collider,
      this.posts.rear.collider,
    ];
  }
  /** The lane floor under a ball resting in a well, for its lamp. */
  wellFloor(stop: LockStop): { x: number; y: number; z: number } {
    const rest =
      LOCK_LANE.stopA -
      LOCK_LANE.stopHalfThickness -
      BALL_RADIUS -
      (stop === "rear" ? LOCK_LANE.stopSpacing : 0);
    const s = laneSectionAt(this.layout, rest);
    return {
      x: (s.near.x + s.far.x) / 2,
      y: (s.yNear + s.yFar) / 2,
      z: (s.near.z + s.far.z) / 2,
    };
  }
  get flapOpen(): number {
    return this.flapOpenness;
  }
  stopUp(stop: LockStop): boolean {
    return this.posts[stop].up && this.postHeight(stop) > 0.999;
  }
  /** 0 when dropped, 1 when fully raised. */
  postHeight(stop: LockStop): number {
    const post = this.posts[stop],
      low = post.raisedY - LOCK_LANE.stopRise - LOCK_LANE.stopSink;
    return Math.max(
      0,
      Math.min(1, (post.body.translation().y - low) / (post.raisedY - low)),
    );
  }
  requestFlap(open: boolean): void {
    this.flapRequested = open;
  }
  requestStop(stop: LockStop, up: boolean): void {
    this.posts[stop].up = up;
  }

  /** Lane distance and lateral position of a point, in the lane's frame. */
  laneCoordinates(p: Vec3): { d: number; offset: number } {
    // Project onto the nearest segment of the lane's near edge.
    const sections = this.layout.sections;
    let best = { d: 0, offset: 0, distance: Infinity };
    for (let i = 0; i + 1 < sections.length; i++) {
      const a = sections[i],
        b = sections[i + 1];
      const ex = b.near.x - a.near.x,
        ez = b.near.z - a.near.z,
        length = Math.hypot(ex, ez);
      const raw = ((p.x - a.near.x) * ex + (p.z - a.near.z) * ez) / length;
      const k = Math.max(0, Math.min(length, raw));
      const offset =
        (p.x - a.near.x) * a.across.x + (p.z - a.near.z) * a.across.z;
      const outside = raw - k,
        distance = Math.abs(outside) + Math.max(0, -offset);
      if (
        distance < best.distance ||
        (distance === best.distance && Math.abs(offset) < Math.abs(best.offset))
      )
        best = { d: a.d + raw, offset, distance };
    }
    return { d: best.d, offset: best.offset };
  }
  /** Whether a ball center lies over the lane floor in plan. */
  inLane(p: Vec3): boolean {
    const { d, offset } = this.laneCoordinates(p);
    return (
      d >= 0 &&
      d <= LOCK_LANE.length &&
      offset >= -0.002 &&
      offset <= laneSectionWidth(this.layout, d) + 0.002
    );
  }
  /** Crossing fractions of the lane's entry and lip switches. */
  crossings(
    from: Vec3,
    to: Vec3,
  ): { entry: number | null; lip: number | null } {
    return {
      entry: sweptSwitch(from, to, this.entrySwitch, 0),
      lip: sweptSwitch(from, to, this.lipSwitch, 0),
    };
  }

  /**
   * Move the flap and stops toward their requests for one microstep. A part
   * whose swept volume holds a ball waits, so no actuator ever drives
   * through a ball.
   */
  step(dt: number, balls: readonly LockBall[]): void {
    const goal = this.flapRequested ? 1 : 0;
    if (this.flapOpenness !== goal) {
      const next =
        goal > this.flapOpenness
          ? Math.min(1, this.flapOpenness + dt / LOCK_LANE.flapSeconds)
          : Math.max(0, this.flapOpenness - dt / LOCK_LANE.flapSeconds);
      if (!balls.some((b) => this.inFlapSweep(b.body.translation()))) {
        this.flapOpenness = next;
      }
    }
    const pose = this.flapPose(this.flapOpenness);
    this.flap.body.setNextKinematicTranslation(pose.position);
    this.flap.body.setNextKinematicRotation(pose.rotation);
    for (const stop of ["front", "rear"] as const) {
      const post = this.posts[stop],
        low = post.raisedY - LOCK_LANE.stopRise - LOCK_LANE.stopSink,
        y = post.body.translation().y;
      let next = post.up
        ? Math.min(post.raisedY, y + LOCK_LANE.stopSpeed * dt)
        : Math.max(low, y - LOCK_LANE.stopSpeed * dt);
      // Rising is the only stroke that can drive into a ball.
      if (
        next > y &&
        balls.some((b) => this.overPost(stop, b.body.translation()))
      )
        next = y;
      // Teleport rather than set a kinematic target, and sink the stop
      // well clear (`stopSink`). With either a kinematic target or a stop
      // parked just below the floor, the engine kept reporting its last
      // contact against a ball held at the stop, and the ball stayed pinned
      // after the stop had dropped (rapier3d-compat 0.21).
      if (next !== y)
        post.body.setTranslation({ x: post.x, y: next, z: post.z }, true);
    }
  }

  private inFlapSweep(p: Vec3): boolean {
    // The flap sweeps a sector about its hinge; bound it by the hinge circle
    // on the channel side, padded by a ball radius.
    const dx = p.x - this.hinge.x,
      dz = p.z - this.hinge.z;
    if (Math.hypot(dx, dz) > this.closedArm.length() + BALL_RADIUS + 0.004)
      return false;
    if (p.y > this.hinge.y + LOCK_LANE.flapHeight + BALL_RADIUS) return false;
    // Only the return-channel side of the wall line is swept.
    const across = this.layout.sections[0].across;
    const lateral = dx * across.x + dz * across.z;
    return lateral < BALL_RADIUS + 0.003;
  }

  private overPost(stop: LockStop, p: Vec3): boolean {
    const post = this.posts[stop];
    const along = (p.x - post.x) * post.along.x + (p.z - post.z) * post.along.z;
    return (
      Math.abs(along) < LOCK_LANE.stopHalfThickness + BALL_RADIUS + 0.001 &&
      this.inLane(p)
    );
  }

  replayState() {
    const post = (stop: LockStop) => ({
      up: this.posts[stop].up,
      y: this.posts[stop].body.translation().y,
    });
    return {
      flapRequested: this.flapRequested,
      flapOpenness: this.flapOpenness,
      front: post("front"),
      rear: post("rear"),
    };
  }
}

function laneSectionWidth(layout: LockLaneLayout, d: number): number {
  const s = laneSectionAt(layout, d);
  return Math.hypot(s.far.x - s.near.x, s.far.z - s.near.z);
}
