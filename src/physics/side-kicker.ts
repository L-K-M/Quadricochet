import RAPIER from "@dimforge/rapier3d-compat";
import { ContactCoil } from "../mechanisms/coil";
import type { PlayerId } from "../core/scoring";
import { PocketKicker } from "./pocket-kicker";
import { searchSwitchContact } from "./contact-switch";
import { crownHeight } from "../table/crown";
/** A ball this close to the kicker's centre line, metres, counts as centred. */
const CENTRED = 0.02;
/**
 * Highest ball-centre height above the crown, metres, that a collider-free
 * kicker treats as resting on the playfield: a 13.5 mm radius plus slack.
 */
const RESTING_ELEVATION = 0.025;
/** Visible sensed boundary kicker for otherwise low-slope midpoint rail sections. */
export class SideKicker {
  /** Null for collider-free variants, which sense balls by proximity instead. */
  readonly collider: RAPIER.Collider | null;
  readonly axis: "x" | "z";
  private readonly coil: ContactCoil;
  private readonly switchBottom: number;
  private readonly maxSpeed: number;
  private readonly colliderFree: boolean;
  private readonly senseRadius: number;
  private readonly halfLength: number;
  readonly pockets: PocketKicker[];
  private lastBallId: string | null = null;
  /**
   * Radians off the inward axis. Positive angles kick away from the side
   * of the kicker the ball touches, negative ones toward it; a centred
   * ball alternates sides.
   */
  private readonly kickAngle: number;
  private kicks = 0;
  constructor(
    world: RAPIER.World,
    readonly side: -1 | 1,
    options: {
      halfLength?: number;
      impulse?: number;
      switchBottom?: number;
      pockets?: boolean;
      axis?: "x" | "z";
      maxSpeed?: number;
      colliderFree?: boolean;
      senseRadius?: number;
      kickAngle?: number;
      /** Fixed collider struck instead of the default rail plate. */
      hardware?: RAPIER.Collider;
    } = {},
  ) {
    const halfLength = options.halfLength ?? 0.3,
      impulse = options.impulse ?? 0.12,
      axis = options.axis ?? "x",
      colliderFree = options.colliderFree ?? false,
      senseRadius = options.senseRadius ?? 0.02;
    this.axis = axis;
    if (
      (side !== -1 && side !== 1) ||
      (axis !== "x" && axis !== "z") ||
      !Number.isFinite(halfLength) ||
      halfLength <= 0 ||
      halfLength > 0.3 ||
      !Number.isFinite(impulse) ||
      impulse <= 0 ||
      (options.switchBottom !== undefined &&
        (!Number.isFinite(options.switchBottom) ||
          options.switchBottom < 0 ||
          options.switchBottom >= 0.12))
    )
      throw new RangeError("Invalid side kicker geometry or impulse");
    if (
      options.maxSpeed !== undefined &&
      (!Number.isFinite(options.maxSpeed) || options.maxSpeed <= 0)
    )
      throw new RangeError("Invalid side kicker geometry or impulse");
    if (!Number.isFinite(senseRadius) || senseRadius <= 0 || senseRadius > 0.1)
      throw new RangeError("Invalid side kicker geometry or impulse");
    this.colliderFree = colliderFree;
    this.kickAngle = options.kickAngle ?? 0;
    this.senseRadius = senseRadius;
    this.halfLength = halfLength;
    this.collider = colliderFree
      ? null
      : (options.hardware ??
        world.createCollider(
          axis === "x"
            ? RAPIER.ColliderDesc.cuboid(
                0.005,
                0.06,
                halfLength,
              ).setTranslation(side * 1.193, 0.06, 0)
            : RAPIER.ColliderDesc.cuboid(
                halfLength,
                0.06,
                0.005,
              ).setTranslation(0, 0.06, side * 0.675),
        ));
    this.coil = new ContactCoil(`side-${axis}-${side}`, 240, impulse);
    this.switchBottom = options.switchBottom ?? -Number.MAX_VALUE;
    this.maxSpeed = options.maxSpeed ?? Number.MAX_VALUE;
    // Each side serves two seats; give both shooter-side pockets a sensed pad
    // unless an experimental pocket geometry (outlane or feeder curb) owns it.
    const players: PlayerId[] =
      axis === "x" ? (side === -1 ? [1, 4] : [2, 3]) : [];
    this.pockets =
      options.pockets === false
        ? []
        : players.map((player) => new PocketKicker(world, player));
  }
  replayState() {
    return {
      side: this.side,
      axis: this.axis,
      coil: this.coil.replayState(),
      lastBallId: this.lastBallId,
      pockets: this.pockets.map((pocket) => pocket.replayState()),
      ...(this.maxSpeed < Number.MAX_VALUE ? { maxSpeed: this.maxSpeed } : {}),
      ...(this.switchBottom > -Number.MAX_VALUE
        ? { switchBottom: this.switchBottom }
        : {}),
      ...(this.colliderFree
        ? { colliderFree: true, senseRadius: this.senseRadius }
        : {}),
      // An angled kicker's next centred kick depends on how many it fired.
      ...(this.kickAngle !== 0
        ? { kickAngle: this.kickAngle, kicks: this.kicks }
        : {}),
    };
  }
  private kickDirection(offset: number): { x: number; y: number; z: number } {
    // Angle away from the half of the kicker the ball touches; a ball
    // touching near the centre line alternates sides so neither
    // neighbouring corner is favoured.
    const sign =
        Math.abs(offset) > CENTRED
          ? -Math.sign(offset)
          : this.kicks % 2 === 0
            ? 1
            : -1,
      inward = Math.cos(this.kickAngle),
      along = sign * Math.sin(this.kickAngle);
    return this.axis === "x"
      ? { x: -this.side * inward, y: 0, z: along }
      : { x: along, y: 0, z: -this.side * inward };
  }
  /** The physical collider; collider-free proximity variants have none. */
  requireCollider(): RAPIER.Collider {
    if (!this.collider)
      throw new Error("This side kicker is collider-free and has no collider");
    return this.collider;
  }
  /** Caller invokes after stepping; contacts are collected before applying a coil impulse. */
  step(
    world: RAPIER.World,
    tick: number,
    balls: readonly {
      id: string;
      body: RAPIER.RigidBody;
      collider: RAPIER.Collider;
    }[],
  ): void {
    const contacts: {
      id: string;
      body: RAPIER.RigidBody;
      point: { x: number; y: number; z: number };
    }[] = [];
    for (const ball of balls) {
      const velocity = Math.hypot(
        ball.body.linvel().x,
        ball.body.linvel().y,
        ball.body.linvel().z,
      );
      if (this.colliderFree) {
        const p = ball.body.translation();
        const center =
          this.axis === "x"
            ? { x: this.side * 1.193, y: 0.06, z: 0 }
            : { x: 0, y: 0.06, z: this.side * 0.675 };
        const along =
          this.axis === "x"
            ? Math.max(
                -this.halfLength,
                Math.min(this.halfLength, p.z - center.z),
              )
            : Math.max(
                -this.halfLength,
                Math.min(this.halfLength, p.x - center.x),
              );
        const closest =
          this.axis === "x"
            ? { x: center.x, y: center.y, z: center.z + along }
            : { x: center.x + along, y: center.y, z: center.z };
        // Measure across the playfield, and separately require the ball to
        // rest on it: a ball against the rail sits about 30 mm above the
        // plate's centre height, outside any sense radius small enough to
        // stay at the rail.
        const distance = Math.hypot(p.x - closest.x, p.z - closest.z),
          elevation = p.y - crownHeight(p.x, p.z);
        if (
          distance <= this.senseRadius &&
          elevation >= 0 &&
          elevation <= RESTING_ELEVATION &&
          velocity <= this.maxSpeed &&
          p.y >= this.switchBottom
        )
          contacts.push({
            id: ball.id,
            body: ball.body,
            point: { x: p.x, y: p.y, z: p.z },
          });
        continue;
      }
      const contact = this.collider
        ? searchSwitchContact(world, this.collider, ball)
        : null;
      if (
        contact &&
        velocity <= this.maxSpeed &&
        (this.axis === "x"
          ? contact.normal1.x * -this.side
          : contact.normal1.z * -this.side) > 0.5 &&
        contact.point1.y >= this.switchBottom
      )
        contacts.push({ id: ball.id, body: ball.body, point: contact.point1 });
    }
    contacts.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    // Rotate among simultaneously touching balls so a persistent contact
    // cannot monopolize every coil cycle and strand another ball forever.
    const next =
      contacts.find(
        (contact) => this.lastBallId !== null && contact.id > this.lastBallId,
      ) ?? contacts[0];
    if (
      next &&
      this.coil.fire(tick, next.body, {
        direction: this.kickDirection(
          this.axis === "x" ? next.point.z : next.point.x,
        ),
        // Push through the ball's centre: an off-centre angled push would
        // also spin it, and that spin steers it along the wall it rests on.
        point: next.body.translation(),
      })
    ) {
      this.lastBallId = next.id;
      this.kicks++;
    }
    for (const pocket of this.pockets) pocket.step(world, tick, balls);
  }
}
