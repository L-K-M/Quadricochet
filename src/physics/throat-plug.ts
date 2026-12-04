import type RAPIER from "@dimforge/rapier3d-compat";
import { ContactCoil } from "../mechanisms/coil";
import { crownHeight } from "../table/crown";
import { verticalPrism, type CornerFiller, type Point } from "./corner-filler";

/**
 * Half-plan of the +x plug, angle increasing in the x-z plane. The apex
 * points at the table centre on the z = 0 midline; the flanks keep about
 * 8 mm clear of the ball paths leaving both neighbouring shooter lanes.
 */
const PLUG: readonly Point[] = [
  { x: 0.93, z: -0.04 },
  { x: 0.97, z: -0.04 },
  { x: 0.97, z: 0.04 },
  { x: 0.93, z: 0.04 },
  { x: 0.87, z: 0 },
];
/** Below the crown, and level with the tops of the neighbouring lane rails. */
const BOTTOM = -0.04;
const TOP = 0.155;

/**
 * Visible solid plugs sealing the gap between the two shooter-lane exits
 * at each side midpoint. The crown's z = 0 ridge runs straight into that
 * gap, and the enclosed bay behind it has no exit a resting ball can
 * reach, so without the plug most launched balls end up parked there.
 */
export function installThroatPlugs(world: RAPIER.World): CornerFiller[] {
  return ([-1, 1] as const).map((side) => {
    const polygon = side === 1 ? PLUG : [...PLUG].reverse();
    return verticalPrism(
      world,
      polygon.map((p) => ({ x: side * p.x, z: p.z })),
      BOTTOM,
      TOP,
    );
  });
}

type Ball = { id: string; body: RAPIER.RigidBody; collider: RAPIER.Collider };

/** Sensed region: centred 5 mm behind the plug apex, covering both flanks. */
const SENSE_X = 0.875;
const SENSE_RADIUS = 0.06;
/** Only a ball this slow, m/s, counts as settled. */
const MAX_SPEED = 0.1;
/** Highest ball-centre height above the crown, metres, counted as resting. */
const RESTING_ELEVATION = 0.025;
/** A ball this close to the midline, metres, counts as centred. */
const CENTRED = 0.02;
const IMPULSE = 0.05;
const KICK_ANGLE = (50 * Math.PI) / 180;
const COOLDOWN_TICKS = 240;

/**
 * Proximity-sensed kicker in front of each throat plug. The plug's flanks
 * and the ends of the neighbouring lanes' inner rails leave two shallow
 * notches under the launch path, where a settled ball may touch nothing
 * but the rail end, so a contact switch on the plug cannot cover them.
 * The kick goes back toward the table centre, angled across the midline:
 * a ball's own side is walled by the lane mouth beside it, and a kick
 * straight up the midline meets the crown's grid edges and stops short.
 * With several balls settled here, the one nearest the centre goes first,
 * since the others are behind it.
 */
export class ThroatKicker {
  private readonly coil: ContactCoil;
  private kicks = 0;
  constructor(readonly side: -1 | 1) {
    this.coil = new ContactCoil(`throat-${side}`, COOLDOWN_TICKS, IMPULSE);
  }
  replayState() {
    return {
      side: this.side,
      coil: this.coil.replayState(),
      kicks: this.kicks,
    };
  }
  /** Caller invokes after stepping, with the live balls only. */
  step(tick: number, balls: readonly Ball[]): void {
    const settled = balls
      .filter((ball) => {
        const p = ball.body.translation(),
          v = ball.body.linvel();
        if (Math.hypot(p.x - this.side * SENSE_X, p.z) > SENSE_RADIUS)
          return false;
        const elevation = p.y - crownHeight(p.x, p.z);
        return (
          elevation >= 0 &&
          elevation <= RESTING_ELEVATION &&
          Math.hypot(v.x, v.y, v.z) <= MAX_SPEED
        );
      })
      .map((ball) => ({ ball, p: ball.body.translation() }))
      .sort(
        (a, b) =>
          Math.abs(a.p.x) - Math.abs(b.p.x) ||
          (a.ball.id < b.ball.id ? -1 : a.ball.id > b.ball.id ? 1 : 0),
      );
    const next = settled[0];
    if (!next) return;
    // A centred ball has no own side; alternate so neither flank is
    // favoured.
    const across =
      Math.abs(next.p.z) > CENTRED
        ? -Math.sign(next.p.z)
        : this.kicks % 2 === 0
          ? 1
          : -1;
    const direction = {
      x: -this.side * Math.cos(KICK_ANGLE),
      y: 0,
      z: across * Math.sin(KICK_ANGLE),
    };
    // Push through the ball's centre so the kick adds no spin.
    if (this.coil.fire(tick, next.ball.body, { direction, point: next.p }))
      this.kicks++;
  }
}
