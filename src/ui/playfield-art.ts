import type { PlayerId } from "../core/scoring";
import { HALF_DEPTH, HALF_WIDTH } from "../table/crown";
import { cornerFrame } from "../table/corners";

/**
 * Silkscreen artwork for the ivory playfield, drawn from the table geometry
 * rather than painted by an image generator. A generated picture cannot be
 * registered to the flippers, slings and bumpers it decorates; this keeps
 * every zone outline, insert surround and contact shadow on its hardware.
 * The generated ivory phenolic swatch supplies the painted ground.
 *
 * Corner art is drawn in each seat's own frame: `u` runs from the drain
 * toward the table along the corner diagonal and `s` runs across it. Every
 * corner's hardware is mirror-symmetric about `s = 0`, so the same drawing
 * fits all four seats.
 */

const PLAYERS: readonly PlayerId[] = [1, 2, 3, 4];

/** Canvas size of the painted playfield. 16:9 like the playfield itself. */
export const PLAYFIELD_ART_WIDTH = 3072;
export const PLAYFIELD_ART_HEIGHT = 1728;

/** Seat colors from PLAN 2.2 (amber, cyan, magenta, green). */
export const SEAT_COLORS: Readonly<Record<PlayerId, string>> = {
  1: "#e8aa43",
  2: "#49c8dc",
  3: "#e15ca3",
  4: "#74cb81",
};

const INK = "#1d1712";
const VERMILION = "#c8372a";
const MUSTARD = "#e0a72e";

export interface CornerAxes {
  readonly originX: number;
  readonly originZ: number;
  /** Horizontal unit vector from the drain toward the table. */
  readonly inwardX: number;
  readonly inwardZ: number;
  /** Horizontal unit vector across the corner diagonal. */
  readonly rightX: number;
  readonly rightZ: number;
}

/** Horizontal projection of the drain frame, which is what the camera sees. */
export function cornerAxes(player: PlayerId): CornerAxes {
  const frame = cornerFrame(player);
  const length = Math.hypot(frame.inward.x, frame.inward.z);
  return {
    originX: frame.origin.x,
    originZ: frame.origin.z,
    inwardX: frame.inward.x / length,
    inwardZ: frame.inward.z / length,
    rightX: frame.right.x,
    rightZ: frame.right.z,
  };
}

export function cornerToWorld(
  player: PlayerId,
  u: number,
  s: number,
): { x: number; z: number } {
  const a = cornerAxes(player);
  return {
    x: a.originX + a.inwardX * u + a.rightX * s,
    z: a.originZ + a.inwardZ * u + a.rightZ * s,
  };
}

export interface InsertSpot {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Owning seat, or null for the shared clear inserts at the center. */
  readonly player: PlayerId | null;
}

/**
 * Flush lamp inserts in each corner, in that corner's frame: a graduated
 * row on the diagonal above the lower flippers and an arc beyond the
 * bumpers, as in the approved machine concept. Placement keeps them clear
 * of the resting hardware (checked by tests/playfield-art.test.ts).
 */
const CORNER_INSERTS: readonly { u: number; s: number; radius: number }[] = [
  { u: 0.185, s: 0, radius: 0.0085 },
  { u: 0.228, s: 0, radius: 0.01 },
  { u: 0.275, s: 0, radius: 0.0115 },
  ...[-1.5, -0.5, 0.5, 1.5].map((step) => {
    const angle = step * 0.09,
      radius = 0.622;
    return {
      u: radius * Math.cos(angle),
      s: radius * Math.sin(angle),
      radius: 0.0105,
    };
  }),
];

const CENTER_RING_RADIUS = 0.215;
const CENTER_RING_COUNT = 12;
const IDENTITY_U = 0.4;

export function insertSpots(): InsertSpot[] {
  const spots: InsertSpot[] = [];
  for (const player of PLAYERS)
    for (const insert of CORNER_INSERTS) {
      const p = cornerToWorld(player, insert.u, insert.s);
      spots.push({ ...p, radius: insert.radius, player });
    }
  for (let i = 0; i < CENTER_RING_COUNT; i++) {
    // Offset by half a step so no insert sits on the painted axis lines.
    const angle = ((i + 0.5) * 2 * Math.PI) / CENTER_RING_COUNT;
    spots.push({
      x: CENTER_RING_RADIUS * Math.cos(angle),
      z: CENTER_RING_RADIUS * Math.sin(angle),
      radius: 0.0115,
      player: null,
    });
  }
  return spots;
}

/** Radius of the flush steel disc at the table center. */
export const CENTER_DISC_RADIUS = 0.03;

export interface ArtFootprints {
  /** Round hardware such as pop bumpers, in world meters. */
  readonly circles: readonly { x: number; z: number; radius: number }[];
  /** Convex outlines of fixed hardware standing on the playfield. */
  readonly polygons: readonly (readonly { x: number; z: number }[])[];
  /** Top outline of each seat's raised shooter lane floor. */
  readonly lanes: readonly {
    readonly player: PlayerId;
    readonly outline: readonly { x: number; z: number }[];
  }[];
}

type Context = CanvasRenderingContext2D;

const SCALE = PLAYFIELD_ART_WIDTH / (2 * HALF_WIDTH);

function worldTransform(ctx: Context): void {
  ctx.setTransform(SCALE, 0, 0, SCALE, HALF_WIDTH * SCALE, HALF_DEPTH * SCALE);
}

function cornerTransform(ctx: Context, player: PlayerId): void {
  const a = cornerAxes(player);
  ctx.setTransform(
    a.inwardX * SCALE,
    a.inwardZ * SCALE,
    a.rightX * SCALE,
    a.rightZ * SCALE,
    (a.originX + HALF_WIDTH) * SCALE,
    (a.originZ + HALF_DEPTH) * SCALE,
  );
}

/** Deterministic PRNG so the worn paint looks the same on every load. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paintGround(ctx: Context, ground: CanvasImageSource | null): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#efe0bd";
  ctx.fillRect(0, 0, PLAYFIELD_ART_WIDTH, PLAYFIELD_ART_HEIGHT);
  if (ground) {
    // Mirror alternate tiles so the swatch's edges always meet themselves
    // and no seam lines appear across the playfield.
    const tile = 1024;
    for (let row = 0; row * tile < PLAYFIELD_ART_HEIGHT; row++)
      for (let column = 0; column * tile < PLAYFIELD_ART_WIDTH; column++) {
        ctx.save();
        ctx.translate(
          column * tile + (column % 2 ? tile : 0),
          row * tile + (row % 2 ? tile : 0),
        );
        ctx.scale(column % 2 ? -1 : 1, row % 2 ? -1 : 1);
        ctx.drawImage(ground, 0, 0, tile, tile);
        ctx.restore();
      }
  }
  // Faint yellowing toward the edges, where decades of light and handling
  // age a real playfield most.
  const vignette = ctx.createRadialGradient(
    PLAYFIELD_ART_WIDTH / 2,
    PLAYFIELD_ART_HEIGHT / 2,
    PLAYFIELD_ART_HEIGHT * 0.3,
    PLAYFIELD_ART_WIDTH / 2,
    PLAYFIELD_ART_HEIGHT / 2,
    PLAYFIELD_ART_WIDTH * 0.62,
  );
  vignette.addColorStop(0, "rgba(160, 110, 40, 0)");
  vignette.addColorStop(1, "rgba(160, 110, 40, 0.16)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, PLAYFIELD_ART_WIDTH, PLAYFIELD_ART_HEIGHT);
}

/** Half-width of a corner's flipper zone at distance `u` along its diagonal. */
function zoneHalfWidth(u: number, start: number, apex: number): number {
  const t = Math.min(1, Math.max(0, (u - start) / (apex - start)));
  return 0.272 * Math.pow(1 - Math.pow(t, 1.8), 0.62);
}

function zonePath(ctx: Context, inset: number): void {
  const start = -0.08,
    apex = 0.69 - inset * 1.6,
    steps = 72;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const u = start + ((apex - start) * i) / steps;
    const s = Math.max(0, zoneHalfWidth(u, start, apex) - inset);
    if (i === 0) ctx.moveTo(u, -s);
    else ctx.lineTo(u, -s);
  }
  for (let i = steps; i >= 0; i--) {
    const u = start + ((apex - start) * i) / steps;
    ctx.lineTo(u, Math.max(0, zoneHalfWidth(u, start, apex) - inset));
  }
  ctx.closePath();
}

function star(
  ctx: Context,
  x: number,
  z: number,
  long: number,
  short: number,
  waist: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + long, z);
  ctx.quadraticCurveTo(x + waist, z + waist, x, z + short);
  ctx.quadraticCurveTo(x - waist, z + waist, x - long, z);
  ctx.quadraticCurveTo(x - waist, z - waist, x, z - short);
  ctx.quadraticCurveTo(x + waist, z - waist, x + long, z);
  ctx.closePath();
}

function seatShape(ctx: Context, player: PlayerId, size: number): void {
  ctx.beginPath();
  if (player === 1) {
    // The triangle points toward the table, away from the drain.
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.62, size * 0.94);
    ctx.lineTo(-size * 0.62, -size * 0.94);
    ctx.closePath();
  } else if (player === 2) {
    ctx.rect(-size * 0.78, -size * 0.78, size * 1.56, size * 1.56);
  } else if (player === 3) {
    ctx.moveTo(size, 0);
    ctx.lineTo(0, size);
    ctx.lineTo(-size, 0);
    ctx.lineTo(0, -size);
    ctx.closePath();
  } else ctx.arc(0, 0, size * 0.86, 0, 2 * Math.PI);
}

function paintCorner(ctx: Context, player: PlayerId): void {
  cornerTransform(ctx, player);
  // Seat tint inside the flipper zone, then a silkscreened border: black
  // keyline outside, a vermilion band and a seat-colored band inside.
  zonePath(ctx, 0);
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = SEAT_COLORS[player];
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.0048;
  ctx.stroke();
  zonePath(ctx, 0.0095);
  ctx.strokeStyle = VERMILION;
  ctx.lineWidth = 0.0085;
  ctx.stroke();
  zonePath(ctx, 0.0215);
  ctx.strokeStyle = SEAT_COLORS[player];
  ctx.lineWidth = 0.0055;
  ctx.stroke();

  // Fan of fine rays behind the drain, a common early-1960s flourish.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.0016;
  for (let i = -3; i <= 3; i++) {
    const angle = i * 0.2;
    ctx.beginPath();
    ctx.moveTo(0.035 * Math.cos(angle), 0.035 * Math.sin(angle));
    ctx.lineTo(0.06 * Math.cos(angle), 0.06 * Math.sin(angle));
    ctx.stroke();
  }

  // Seat identity, large and solid, between the upper flippers.
  ctx.save();
  ctx.translate(IDENTITY_U, 0);
  seatShape(ctx, player, 0.034);
  ctx.fillStyle = INK;
  ctx.fill();
  seatShape(ctx, player, 0.0275);
  ctx.fillStyle = SEAT_COLORS[player];
  ctx.fill();
  ctx.restore();

  // Painted chevrons lead the eye from the insert row to the upper zone.
  ctx.fillStyle = VERMILION;
  for (const u of [0.315, 0.338]) {
    ctx.beginPath();
    ctx.moveTo(u + 0.012, 0);
    ctx.lineTo(u - 0.004, 0.016);
    ctx.lineTo(u - 0.011, 0.016);
    ctx.lineTo(u + 0.005, 0);
    ctx.lineTo(u - 0.011, -0.016);
    ctx.lineTo(u - 0.004, -0.016);
    ctx.closePath();
    ctx.fill();
  }

  // Thin guide arcs echoing the insert arc beyond the bumpers.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.0018;
  for (const radius of [0.594, 0.65]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, -0.17, 0.17);
    ctx.stroke();
  }
}

function paintCenter(ctx: Context): void {
  worldTransform(ctx);
  ctx.lineCap = "round";
  // Axis lines and four-point stars, like the concept's central cross.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.0026;
  ctx.beginPath();
  ctx.moveTo(-0.44, 0);
  ctx.lineTo(0.44, 0);
  ctx.moveTo(0, -0.585);
  ctx.lineTo(0, 0.585);
  ctx.stroke();
  for (const [x, z, long, short] of [
    [-0.36, 0, 0.075, 0.03],
    [0.36, 0, 0.075, 0.03],
    [0, -0.4, 0.03, 0.075],
    [0, 0.4, 0.03, 0.075],
  ]) {
    star(ctx, x, z, long, short, 0.007);
    ctx.fillStyle = INK;
    ctx.fill();
    star(ctx, x, z, long * 0.78, short * 0.78, 0.005);
    ctx.fillStyle = VERMILION;
    ctx.fill();
  }

  // Sweeping double lines from each flipper zone into the medallion, and
  // pinstripe ladders at the top and bottom center, after the concept.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      for (const [offset, color, width] of [
        [0, INK, 0.0028],
        [0.014, VERMILION, 0.0034],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(sx * (0.62 - offset), sz * (0.5 + offset * 0.4));
        ctx.bezierCurveTo(
          sx * (0.42 - offset),
          sz * (0.42 + offset * 0.3),
          sx * (0.3 - offset * 0.5),
          sz * (0.3 + offset * 0.5),
          sx * (0.205 + offset * 0.6),
          sz * (0.17 + offset * 0.6),
        );
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      }
    }
  for (const sz of [-1, 1]) {
    ctx.strokeStyle = INK;
    for (const [z, half, width] of [
      [0.6, 0.26, 0.0026],
      [0.615, 0.2, 0.0022],
      [0.628, 0.14, 0.0018],
    ]) {
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(-half, sz * z);
      ctx.lineTo(-0.035, sz * z);
      ctx.moveTo(0.035, sz * z);
      ctx.lineTo(half, sz * z);
      ctx.stroke();
    }
    star(ctx, 0, sz * 0.614, 0.024, 0.03, 0.005);
    ctx.fillStyle = INK;
    ctx.fill();
    star(ctx, 0, sz * 0.614, 0.017, 0.022, 0.0035);
    ctx.fillStyle = VERMILION;
    ctx.fill();
  }

  // The medallion: mustard band between black keylines, inner vermilion.
  ctx.beginPath();
  ctx.arc(0, 0, 0.262, 0, 2 * Math.PI);
  ctx.arc(0, 0, 0.17, 0, 2 * Math.PI, true);
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = MUSTARD;
  ctx.fill();
  ctx.globalAlpha = 1;
  for (const [radius, color, width] of [
    [0.262, INK, 0.005],
    [0.252, VERMILION, 0.006],
    [0.17, INK, 0.004],
    [0.162, MUSTARD, 0.0025],
  ] as const) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  // A sunburst around the steel disc at the very center.
  ctx.fillStyle = VERMILION;
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8,
      spread = 0.07;
    ctx.beginPath();
    ctx.moveTo(
      0.038 * Math.cos(angle - spread),
      0.038 * Math.sin(angle - spread),
    );
    ctx.lineTo(0.075 * Math.cos(angle), 0.075 * Math.sin(angle));
    ctx.lineTo(
      0.038 * Math.cos(angle + spread),
      0.038 * Math.sin(angle + spread),
    );
    ctx.closePath();
    ctx.fill();
  }
}

function paintBorder(ctx: Context): void {
  worldTransform(ctx);
  for (const [inset, color, width] of [
    [0.012, INK, 0.0045],
    [0.022, VERMILION, 0.004],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.strokeRect(
      -HALF_WIDTH + inset,
      -HALF_DEPTH + inset,
      2 * (HALF_WIDTH - inset),
      2 * (HALF_DEPTH - inset),
    );
  }
}

/** Painted surround for each flush insert: black ring, then a seat ring. */
/**
 * Shooter lane floors: a worn cream strip with a black keyline and vermilion
 * chevrons pointing up the lane, painted where the raised floor samples the
 * silkscreen. The chevrons follow the lane's own axis, taken from its outline.
 */
function paintShooterLanes(ctx: Context, lanes: ArtFootprints["lanes"]): void {
  for (const { player, outline } of lanes) {
    if (outline.length < 3) continue;
    worldTransform(ctx);
    ctx.beginPath();
    outline.forEach((p, i) =>
      i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z),
    );
    ctx.closePath();
    ctx.fillStyle = "#e2cb98";
    ctx.fill();
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.0022;
    ctx.stroke();

    // The plunger end of the lane is its lowest-u edge.
    const a = cornerAxes(player);
    const local = outline.map((p) => ({
      u: (p.x - a.originX) * a.inwardX + (p.z - a.originZ) * a.inwardZ,
      s: (p.x - a.originX) * a.rightX + (p.z - a.originZ) * a.rightZ,
    }));
    const start = Math.min(...local.map((p) => p.u)),
      end = Math.max(...local.map((p) => p.u)),
      base = local.filter((p) => p.u < start + 1e-6),
      axis = base.reduce((sum, p) => sum + p.s, 0) / base.length,
      half = Math.max(...base.map((p) => Math.abs(p.s - axis)));
    cornerTransform(ctx, player);
    ctx.fillStyle = VERMILION;
    for (let u = start + 0.12; u < end - 0.03; u += 0.055) {
      const w = half * 0.62;
      ctx.beginPath();
      ctx.moveTo(u + 0.011, axis);
      ctx.lineTo(u - 0.004, axis + w);
      ctx.lineTo(u - 0.011, axis + w);
      ctx.lineTo(u + 0.004, axis);
      ctx.lineTo(u - 0.011, axis - w);
      ctx.lineTo(u - 0.004, axis - w);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function paintInsertSurrounds(ctx: Context): void {
  worldTransform(ctx);
  for (const spot of insertSpots()) {
    ctx.beginPath();
    ctx.arc(spot.x, spot.z, spot.radius + 0.0062, 0, 2 * Math.PI);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(spot.x, spot.z, spot.radius + 0.0038, 0, 2 * Math.PI);
    ctx.fillStyle = spot.player ? SEAT_COLORS[spot.player] : MUSTARD;
    ctx.fill();
  }
}

/**
 * Soft contact shadows under fixed hardware. The four overhead lights are
 * symmetric, so the shadows are centered rather than cast in one direction.
 * The shape is drawn far off the canvas and only its blurred shadow lands
 * on the playfield.
 */
function paintContactShadows(ctx: Context, footprints: ArtFootprints): void {
  const away = PLAYFIELD_ART_WIDTH * 4;
  worldTransform(ctx);
  ctx.save();
  ctx.translate(-away / SCALE, 0);
  ctx.shadowOffsetX = away;
  ctx.shadowColor = "rgba(48, 30, 12, 0.5)";
  ctx.shadowBlur = 0.012 * SCALE;
  ctx.fillStyle = "#000";
  for (const circle of footprints.circles) {
    ctx.beginPath();
    ctx.arc(circle.x, circle.z, circle.radius, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.shadowColor = "rgba(48, 30, 12, 0.34)";
  ctx.shadowBlur = 0.008 * SCALE;
  for (const polygon of footprints.polygons) {
    if (polygon.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(polygon[0].x, polygon[0].z);
    for (const point of polygon.slice(1)) ctx.lineTo(point.x, point.z);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Scattered fine wear: tiny pale scuffs where balls have rolled for years. */
function paintWear(ctx: Context): void {
  const next = random(1961);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.strokeStyle = "rgba(255, 250, 235, 0.35)";
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 900; i++) {
    const x = next() * PLAYFIELD_ART_WIDTH,
      y = next() * PLAYFIELD_ART_HEIGHT,
      angle = next() * Math.PI,
      length = 4 + next() * 14;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
}

/**
 * Paint the complete playfield into a canvas of PLAYFIELD_ART_WIDTH by
 * PLAYFIELD_ART_HEIGHT pixels. The top row is world z = -HALF_DEPTH and the
 * left column x = -HALF_WIDTH, matching the crown mesh's UVs with the
 * texture's default vertical flip.
 */
export function paintPlayfield(
  ctx: Context,
  footprints: ArtFootprints,
  ground: CanvasImageSource | null,
): void {
  ctx.save();
  paintGround(ctx, ground);
  paintBorder(ctx);
  paintCenter(ctx);
  for (const player of PLAYERS) paintCorner(ctx, player);
  paintInsertSurrounds(ctx);
  paintShooterLanes(ctx, footprints.lanes);
  paintContactShadows(ctx, footprints);
  paintWear(ctx);
  ctx.restore();
}
