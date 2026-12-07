import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { cornerFrame, cornerPoint } from "../table/corners";
import { crownGradient, crownHeight } from "../table/crown";
import { RampPassages, type RampSwitch } from "../mechanisms/ramp";
import { sweptSwitch, type SwitchPlane, type Vec3 } from "./swept-switch";

/**
 * Return ramp: a spinner-aligned approach climbs to a crest, a
 * covered U-turn reverses the ball while it is slow, and a descending return
 * lands it in its own corner's inlane. A single low guide rail separates that
 * inlane from the outlane: it swings wide of the slingshot's base corner and
 * ends beside the lower flipper's pivot, so the ball reaches the bat's upper
 * face and no ball can pass behind the pivot from the inlane side.
 * Everything after the crest runs downhill, so a ball that reaches the crest
 * needs no powered help to finish. There is no diverter yet, so every
 * completed passage takes the RETURN route.
 *
 * The layout is given for player 1 in that corner's frame (`u` from the drain
 * toward the table, `s` to the seated player's right); other corners reflect
 * it the way their spinners are reflected. Heights are absolute.
 */
export interface ReturnRampLayout {
  /** Spinner axle position the approach is aligned with. */
  readonly spinnerU: number;
  readonly spinnerS: number;
  /** Approach heading, radians from `+u` toward `-s`. */
  readonly heading: number;
  /** Distance from the spinner to the flush entry lip. */
  readonly entryGap: number;
  /** Horizontal length of the climbing approach. */
  readonly approachLength: number;
  readonly crestHeight: number;
  /** Centerline radius of the covered U-turn. */
  readonly turnRadius: number;
  /** Height lost through the U-turn. */
  readonly turnDrop: number;
  /** Straight run after the U-turn before the return bends toward its exit. */
  readonly returnRun: number;
  /** Flush exit lip on the playfield and the exit heading in the frame. */
  readonly exitU: number;
  readonly exitS: number;
  readonly exitHeadingU: number;
  readonly exitHeadingS: number;
  /** Inlane guide rail control points (u, s), from the exit lip's outer wall. */
  readonly inlaneRail: readonly (readonly [number, number])[];
  /** Height of the inlane guide rail above the crown. */
  readonly inlaneRailHeight: number;
  /** Inside width of the channel and its flared entry mouth. */
  readonly width: number;
  readonly mouthWidth: number;
  readonly railHeight: number;
}

/**
 * Measured upper-flipper shots through the spinner (45 ms stroke, 960 Hz)
 * cross u = 0.5 near s = -0.205 heading 41 to 50 degrees, at about 2 m/s, so
 * the approach follows that line and the crest is only about 5 cm above the
 * local crown.
 */
export const RETURN_RAMP_LAYOUT: ReturnRampLayout = {
  spinnerU: 0.5,
  spinnerS: -0.205,
  heading: (46 * Math.PI) / 180,
  entryGap: 0.06,
  approachLength: 0.26,
  crestHeight: 0.155,
  turnRadius: 0.09,
  turnDrop: 0.008,
  returnRun: 0.12,
  exitU: 0.32,
  exitS: -0.24,
  exitHeadingU: -1,
  exitHeadingS: 0.05,
  // Keeps at least 33 mm from the slingshot's base corner at (0.183, -0.19)
  // and ends 15 mm from the lower flipper's pivot cap.
  inlaneRail: [
    [0.318, -0.265],
    [0.24, -0.258],
    [0.185, -0.236],
    [0.15, -0.205],
    [0.13, -0.165],
    [0.1213, -0.1151],
  ],
  inlaneRailHeight: 0.03,
  width: 0.05,
  mouthWidth: 0.08,
  railHeight: 0.04,
};

/** Clear canopy height over the U-turn floor; it keeps fast balls inside. */
const COVER_HEIGHT = 0.04;
/** Floor slab thickness, so a ball below cannot pass up through the floor. */
const FLOOR_THICKNESS = 0.006;
/** The lips sit just below the crown so a rolling ball meets no step. */
const LIP_DEPTH = 0.0005;
/** Length over which the lips blend from the crown's cross slope to level. */
const LIP_BLEND = 0.1;

export interface RampSection {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Horizontal unit tangent along the direction of travel. */
  readonly tx: number;
  readonly tz: number;
  readonly width: number;
  /** Floor rise per metre toward the section's left (+side) edge. */
  readonly bank: number;
  readonly covered: boolean;
  /** Path stage, used by fixtures to check ordered progress. */
  readonly stage: "approach" | "turn" | "return";
}

interface LocalPoint {
  u: number;
  s: number;
  y: number;
  stage: RampSection["stage"];
  covered: boolean;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Centerline samples in player 1's frame, before reflection. */
function localPath(layout: ReturnRampLayout): LocalPoint[] {
  const du = Math.cos(layout.heading),
    ds = -Math.sin(layout.heading);
  // Toward the U-turn's center, on the -s side of the approach.
  const nu = ds,
    ns = -du;
  const entry = {
    u: layout.spinnerU + du * layout.entryGap,
    s: layout.spinnerS + ds * layout.entryGap,
  };
  const crest = {
    u: entry.u + du * layout.approachLength,
    s: entry.s + ds * layout.approachLength,
  };
  const points: LocalPoint[] = [];
  const approachSteps = 30;
  for (let i = 0; i <= approachSteps; i++) {
    const t = i / approachSteps;
    points.push({
      u: entry.u + du * layout.approachLength * t,
      s: entry.s + ds * layout.approachLength * t,
      y: Number.NaN, // filled once the entry height is known in world space
      stage: "approach",
      covered: false,
    });
  }
  const center = {
    u: crest.u + nu * layout.turnRadius,
    s: crest.s + ns * layout.turnRadius,
  };
  const turnSteps = 36;
  for (let i = 1; i <= turnSteps; i++) {
    const angle = (Math.PI * i) / turnSteps;
    // Start at the crest (opposite the normal) and sweep through the far side.
    const cu = -nu * Math.cos(angle) + du * Math.sin(angle),
      cs = -ns * Math.cos(angle) + ds * Math.sin(angle);
    points.push({
      u: center.u + cu * layout.turnRadius,
      s: center.s + cs * layout.turnRadius,
      y: layout.crestHeight - layout.turnDrop * (i / turnSteps),
      stage: "turn",
      covered: true,
    });
  }
  // Return: straight back along -heading, then a cubic blend into the exit
  // heading at the exit lip.
  const start = points[points.length - 1];
  const runEnd = {
    u: start.u - du * layout.returnRun,
    s: start.s - ds * layout.returnRun,
  };
  const exitLength = Math.hypot(layout.exitHeadingU, layout.exitHeadingS);
  const eu = layout.exitHeadingU / exitLength,
    es = layout.exitHeadingS / exitLength;
  const blendLength = Math.hypot(
    layout.exitU - runEnd.u,
    layout.exitS - runEnd.s,
  );
  const returnSteps = 40;
  const returnPoints: { u: number; s: number }[] = [];
  for (let i = 1; i <= returnSteps; i++) {
    const t = i / returnSteps;
    const runShare = layout.returnRun / (layout.returnRun + blendLength);
    if (t <= runShare) {
      const k = t / runShare;
      returnPoints.push({
        u: start.u - du * layout.returnRun * k,
        s: start.s - ds * layout.returnRun * k,
      });
    } else {
      // Cubic Hermite from the run's end (tangent -heading) to the exit.
      const k = (t - runShare) / (1 - runShare),
        k2 = k * k,
        k3 = k2 * k;
      const h00 = 2 * k3 - 3 * k2 + 1,
        h10 = k3 - 2 * k2 + k,
        h01 = -2 * k3 + 3 * k2,
        h11 = k3 - k2;
      returnPoints.push({
        u:
          h00 * runEnd.u +
          h10 * blendLength * -du +
          h01 * layout.exitU +
          h11 * blendLength * eu,
        s:
          h00 * runEnd.s +
          h10 * blendLength * -ds +
          h01 * layout.exitS +
          h11 * blendLength * es,
      });
    }
  }
  for (const p of returnPoints)
    points.push({ ...p, y: Number.NaN, stage: "return", covered: false });
  return points;
}

/** The inlane rail reaches this far below the crown so no ball slips under. */
const RAIL_FOOTING = 0.004;
/** Inlane rail thickness. */
const RAIL_THICKNESS = 0.003;

/**
 * World-space centerline sections for one corner. Approach and return heights
 * are eased between the crown at their lips and the crest or turn exit.
 */
export function returnRampSections(
  player: PlayerId,
  layout: ReturnRampLayout = RETURN_RAMP_LAYOUT,
): RampSection[] {
  if (![1, 2, 3, 4].includes(player))
    throw new RangeError("Invalid return ramp player");
  const frame = cornerFrame(player);
  // Spinners mirror s between player pairs; the ramp follows its spinner.
  const reflect = player === 1 || player === 3 ? 1 : -1;
  const local = localPath(layout);
  const world = local.map((p) => {
    const q = cornerPoint(frame, p.u, reflect * p.s);
    return { ...p, x: q.x, z: q.z };
  });
  // Arc length along the horizontal path, for easing heights.
  const distance = [0];
  for (let i = 1; i < world.length; i++)
    distance.push(
      distance[i - 1] +
        Math.hypot(world[i].x - world[i - 1].x, world[i].z - world[i - 1].z),
    );
  const approachEnd =
      world.length -
      1 -
      [...world].reverse().findIndex((p) => p.stage === "approach"),
    returnStart = world.findIndex((p) => p.stage === "return");
  const exitIndex =
    world.length -
    1 -
    [...world].reverse().findIndex((p) => p.stage === "return");
  const entry = world[0],
    exit = world[exitIndex];
  const entryY = crownHeight(entry.x, entry.z) - LIP_DEPTH,
    exitY = crownHeight(exit.x, exit.z) - LIP_DEPTH;
  const turnEndY = layout.crestHeight - layout.turnDrop;
  const sections: RampSection[] = world.map((p, i) => {
    let y = p.y;
    if (p.stage === "approach") {
      const t = distance[i] / distance[approachEnd];
      y = entryY + (layout.crestHeight - entryY) * smooth(t);
    } else if (p.stage === "return") {
      const from = distance[returnStart - 1],
        t = (distance[i] - from) / (distance[exitIndex] - from);
      y = turnEndY + (exitY - turnEndY) * smooth(t);
      // The crown is not monotonic under the eased descent; never let the
      // floor sink beneath it, where the playfield would hide it and the
      // ball would ride the crown instead.
      y = Math.max(y, crownHeight(p.x, p.z) - LIP_DEPTH);
    }
    const a = world[Math.max(0, i - 1)],
      b = world[Math.min(world.length - 1, i + 1)];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const tx = (b.x - a.x) / length,
      tz = (b.z - a.z) / length;
    // Flare the approach mouth and blend both lips into the crown's slope.
    const fromEntry = distance[i],
      toExit = distance[exitIndex] - distance[i];
    const width =
      fromEntry < LIP_BLEND
        ? layout.mouthWidth +
          (layout.width - layout.mouthWidth) * smooth(fromEntry / LIP_BLEND)
        : layout.width;
    let bank = 0;
    const lip =
      fromEntry < LIP_BLEND
        ? { p: entry, k: 1 - smooth(fromEntry / LIP_BLEND) }
        : toExit < LIP_BLEND
          ? { p: exit, k: 1 - smooth(toExit / LIP_BLEND) }
          : null;
    if (lip) {
      const g = crownGradient(lip.p.x, lip.p.z);
      // Left of travel is (tz, -tx) in the horizontal plane.
      bank = (g.x * tz - g.z * tx) * lip.k;
    }
    return {
      x: p.x,
      y,
      z: p.z,
      tx,
      tz,
      width,
      bank,
      covered: p.covered,
      stage: p.stage,
    };
  });
  return sections;
}

/** An opening in one side wall between two return sections (`to` exclusive). */
export interface WallGap {
  readonly from: number;
  readonly to: number;
  /** +1 for the left wall in the direction of travel, -1 for the right. */
  readonly side: 1 | -1;
}

export interface ReturnRampGeometry {
  readonly track: RAPIER.Collider;
  readonly cover: RAPIER.Collider;
  readonly sections: readonly RampSection[];
  readonly vertices: Float32Array;
  /** The ramp's floor, walls and skirts. */
  readonly rampIndices: Uint32Array;
  /** The inlane guide rail; part of the same track collider. */
  readonly railIndices: Uint32Array;
  readonly coverIndices: Uint32Array;
  /** Plan outline of the inlane rail's foot, for its painted shadow. */
  readonly railOutline: readonly { x: number; z: number }[];
}

/** Build one corner's return ramp and inlane rail as fixed trimesh colliders. */
export function buildReturnRamp(
  world: RAPIER.World,
  player: PlayerId,
  layout: ReturnRampLayout = RETURN_RAMP_LAYOUT,
  gap: WallGap | null = null,
): ReturnRampGeometry {
  const sections = returnRampSections(player, layout);
  const vertices: number[] = [];
  const track: number[] = [],
    rail: number[] = [],
    cover: number[] = [];
  for (const section of sections) {
    const lx = section.tz,
      lz = -section.tx;
    for (const side of [1, -1]) {
      const offset = (side * section.width) / 2;
      const x = section.x + lx * offset,
        z = section.z + lz * offset,
        floor = section.y + section.bank * offset;
      // Floor, rail top, cover edge and skirt foot. The side skirts reach
      // below the crown so the ramp stands as a closed island: no ball can
      // roll under a low end of the floor and wedge there.
      vertices.push(x, floor, z);
      vertices.push(x, floor + layout.railHeight, z);
      vertices.push(x, floor + COVER_HEIGHT, z);
      vertices.push(
        x,
        Math.min(floor - FLOOR_THICKNESS, crownHeight(x, z) - RAIL_FOOTING),
        z,
      );
    }
  }
  for (let i = 0; i + 1 < sections.length; i++) {
    const a = i * 8,
      b = (i + 1) * 8;
    // left: a..a+3, right: a+4..a+7
    track.push(a, a + 4, b, a + 4, b + 4, b);
    track.push(a + 3, b + 3, a + 7, a + 7, b + 3, b + 7);
    track.push(a, b, a + 3, a + 3, b, b + 3);
    track.push(a + 4, a + 7, b + 4, a + 7, b + 7, b + 4);
    const open = gap !== null && i >= gap.from && i < gap.to;
    if (!open || gap.side !== 1) track.push(a, a + 1, b, a + 1, b + 1, b);
    if (!open || gap.side !== -1)
      track.push(a + 4, b + 4, a + 5, a + 5, b + 4, b + 5);
    if (sections[i].covered && sections[i + 1].covered)
      cover.push(a + 2, b + 2, a + 6, a + 6, b + 2, b + 6);
  }
  // Inlane guide rail: a thin solid strip standing on the crown along a
  // Catmull-Rom curve through the layout's control points.
  const frame = cornerFrame(player),
    reflect = player === 1 || player === 3 ? 1 : -1;
  const control = layout.inlaneRail.map(([u, s]) => {
    const q = cornerPoint(frame, u, reflect * s);
    return new THREE.Vector3(q.x, 0, q.z);
  });
  const railCurve = new THREE.CatmullRomCurve3(control, false, "centripetal");
  const railSamples = 24;
  const railStart = vertices.length / 3;
  for (let i = 0; i <= railSamples; i++) {
    const t = i / railSamples,
      p = railCurve.getPoint(t),
      tangent = railCurve.getTangent(t);
    const nx = tangent.z,
      nz = -tangent.x,
      length = Math.hypot(nx, nz);
    for (const side of [1, -1]) {
      const x = p.x + ((side * RAIL_THICKNESS) / 2) * (nx / length),
        z = p.z + ((side * RAIL_THICKNESS) / 2) * (nz / length),
        ground = crownHeight(x, z);
      vertices.push(x, ground - RAIL_FOOTING, z);
      vertices.push(x, ground + layout.inlaneRailHeight, z);
    }
  }
  for (let i = 0; i < railSamples; i++) {
    const a = railStart + i * 4,
      b = a + 4;
    // two faces and the top: (a, a+1) one side, (a+2, a+3) the other
    rail.push(a, b, a + 1, a + 1, b, b + 1);
    rail.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
    rail.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3);
  }
  const last = railStart + railSamples * 4;
  const railOutline: { x: number; z: number }[] = [];
  for (const side of [0, 2])
    for (let i = 0; i <= railSamples; i++) {
      const index = railStart + (side ? railSamples - i : i) * 4 + side;
      railOutline.push({ x: vertices[index * 3], z: vertices[index * 3 + 2] });
    }
  // End caps
  rail.push(railStart, railStart + 1, railStart + 2);
  rail.push(railStart + 1, railStart + 3, railStart + 2);
  rail.push(last, last + 2, last + 1, last + 1, last + 2, last + 3);
  // The rail's faces above are listed inward; reverse every triangle so
  // they face out, matching the track's winding.
  for (let i = 0; i < rail.length; i += 3)
    [rail[i + 1], rail[i + 2]] = [rail[i + 2], rail[i + 1]];
  const positions = new Float32Array(vertices),
    trackIndices = new Uint32Array([...track, ...rail]),
    coverIndices = new Uint32Array(cover);
  const flags = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED;
  const trackCollider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(positions, trackIndices, flags).setFriction(
      0.1,
    ),
  );
  const coverCollider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(positions, coverIndices, flags).setFriction(
      0.1,
    ),
  );
  return {
    track: trackCollider,
    cover: coverCollider,
    sections,
    vertices: positions,
    rampIndices: new Uint32Array(track),
    railIndices: new Uint32Array(rail),
    coverIndices,
    railOutline,
  };
}

/** Switch aperture height around a rolling ball's center on the floor. */
const SWITCH_HALF_HEIGHT = 0.02;

/** Plan distance from a point to the segment `from`-`to`. */
function planDistance(
  point: { x: number; z: number },
  from: Vec3,
  to: Vec3,
): number {
  const dx = to.x - from.x,
    dz = to.z - from.z,
    length = dx * dx + dz * dz;
  const t =
    length === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((point.x - from.x) * dx + (point.z - from.z) * dz) / length,
          ),
        );
  return Math.hypot(from.x + dx * t - point.x, from.z + dz * t - point.z);
}

/** A switch plane across the channel at a section, facing travel. */
function switchAt(section: RampSection): SwitchPlane {
  return {
    center: {
      x: section.x,
      y: section.y + 0.0135,
      z: section.z,
    },
    normal: { x: section.tx, y: 0, z: section.tz },
    horizontal: { x: section.tz, y: 0, z: -section.tx },
    vertical: { x: 0, y: 1, z: 0 },
    halfWidth: section.width / 2,
    halfHeight: SWITCH_HALF_HEIGHT,
    direction: 1,
  };
}

export interface RampCrossing {
  readonly feature: Exclude<RampSwitch, "commit">;
  /** Fraction of the microstep at which the ball's center crossed. */
  readonly fraction: number;
  /** True when the ball crossed against the direction of travel. */
  readonly reverse: boolean;
}

/**
 * One corner's installed return ramp: its colliders, its entry, crest and
 * exit switches, and the ordered passage state those switches drive.
 */
export class ReturnRamp {
  readonly id: string;
  readonly geometry: ReturnRampGeometry;
  readonly passages = new RampPassages();
  /** Where a completed passage leaves the ramp: the exit switch. */
  readonly exit: Vec3;
  private readonly switches: readonly {
    feature: RampCrossing["feature"];
    plane: SwitchPlane;
  }[];
  /** A plan circle containing every switch aperture, for cheap culling. */
  private readonly reach: { x: number; z: number; radius: number };
  constructor(
    world: RAPIER.World,
    readonly player: PlayerId,
    layout: ReturnRampLayout = RETURN_RAMP_LAYOUT,
    gap: WallGap | null = null,
  ) {
    this.id = `ramp-${player}`;
    this.geometry = buildReturnRamp(world, player, layout, gap);
    const sections = this.geometry.sections;
    const crest = sections.findIndex((s) => s.stage === "turn");
    let exit = sections.length - 1;
    while (sections[exit].stage !== "return") exit--;
    // Entry sits past the flared mouth, where the channel has its full width;
    // exit sits just above the lip, before the ball leaves the floor.
    const entry = sections.findIndex(
      (s, i) => i > 0 && s.width <= layout.width + 1e-9,
    );
    this.switches = [
      { feature: "entry", plane: switchAt(sections[entry]) },
      { feature: "crest", plane: switchAt(sections[crest]) },
      { feature: "exit", plane: switchAt(sections[exit - 3]) },
    ];
    this.exit = this.switches[2].plane.center;
    const centers = this.switches.map((s) => s.plane.center),
      x = centers.reduce((sum, c) => sum + c.x, 0) / centers.length,
      z = centers.reduce((sum, c) => sum + c.z, 0) / centers.length;
    this.reach = {
      x,
      z,
      radius: Math.max(
        ...this.switches.map(
          ({ plane: p }) =>
            Math.hypot(p.center.x - x, p.center.z - z) + p.halfWidth,
        ),
      ),
    };
  }
  /** Whether a point lies over the ramp's floor in plan. */
  covers(point: Vec3): boolean {
    return this.geometry.sections.some(
      (s) => Math.hypot(s.x - point.x, s.z - point.z) <= s.width / 2,
    );
  }
  /** Switch crossings of a ball center moving from `from` to `to`, in order. */
  crossings(from: Vec3, to: Vec3): RampCrossing[] {
    const found: RampCrossing[] = [];
    // Every live ball is tested every microstep; most are nowhere near.
    if (planDistance(this.reach, from, to) > this.reach.radius) return found;
    for (const { feature, plane } of this.switches) {
      const forward = sweptSwitch(from, to, plane, 0);
      if (forward !== null) {
        found.push({ feature, fraction: forward, reverse: false });
        continue;
      }
      const backward = sweptSwitch(from, to, { ...plane, direction: -1 }, 0);
      if (backward !== null)
        found.push({ feature, fraction: backward, reverse: true });
    }
    return found.sort((a, b) => a.fraction - b.fraction);
  }
  /**
   * Advance one ball's passage through a crossing. Returns true when the
   * ball has completed an ordered entry, crest, commit and exit passage.
   */
  record(ballId: string, crossing: RampCrossing): boolean {
    const result = this.passages.switch(
      ballId,
      crossing.feature,
      true,
      undefined,
      crossing.reverse,
    );
    // With no diverter, a ball past the crest is committed to RETURN.
    if (crossing.feature === "crest" && !crossing.reverse)
      this.passages.switch(ballId, "commit", true, "return");
    return result.completed;
  }
}
