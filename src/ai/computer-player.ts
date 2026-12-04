import { TICKS_PER_SECOND } from "../core/clock";
import type { PlayerId } from "../core/scoring";
import type { Actions } from "../input/bindings";

/** How well a computer seat plays. */
export enum ComputerLevel {
  Easy = "easy",
  Normal = "normal",
  Hard = "hard",
}

export const COMPUTER_LEVELS: readonly ComputerLevel[] = [
  ComputerLevel.Easy,
  ComputerLevel.Normal,
  ComputerLevel.Hard,
];

export const COMPUTER_LEVEL_NAMES: Readonly<Record<ComputerLevel, string>> = {
  [ComputerLevel.Easy]: "Easy",
  [ComputerLevel.Normal]: "Normal",
  [ComputerLevel.Hard]: "Hard",
};

interface Skill {
  /** Ticks between noticing a ball and pressing the button. */
  readonly reactionTicks: number;
  /** Seconds of ball travel the player anticipates when judging a shot. */
  readonly lookaheadSeconds: number;
  /** Chance of letting a ball through that it should have flipped. */
  readonly missChance: number;
  /** Extra reach beyond the flipper arm in which it still swings, metres. */
  readonly margin: number;
}

/**
 * Easy reacts late and misses often; Hard reacts within a few milliseconds
 * and anticipates the ball. None of them can do anything a person cannot:
 * they only press the seat's left, right and launch controls.
 */
const SKILLS: Readonly<Record<ComputerLevel, Skill>> = {
  [ComputerLevel.Easy]: {
    reactionTicks: 36,
    lookaheadSeconds: 0.02,
    missChance: 0.35,
    margin: 0.008,
  },
  [ComputerLevel.Normal]: {
    reactionTicks: 18,
    lookaheadSeconds: 0.05,
    missChance: 0.12,
    margin: 0.014,
  },
  [ComputerLevel.Hard]: {
    reactionTicks: 6,
    lookaheadSeconds: 0.08,
    missChance: 0.03,
    margin: 0.02,
  },
};

/** How long a swing is held before the button is released. */
const HOLD_TICKS = Math.round(0.18 * TICKS_PER_SECOND);
/** Rest after a swing before the same side may swing again. */
const RECOVER_TICKS = Math.round(0.08 * TICKS_PER_SECOND);
/** Flipper rubber half-thickness plus the ball radius, metres. */
const CONTACT_RADIUS = 0.0125 + 0.0135;
/** Launch hold range in seconds; one second is a full plunger pull. */
const LAUNCH_HOLD_SECONDS: readonly [number, number] = [0.35, 0.95];

export interface BallView {
  readonly x: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
}

export interface FlipperView {
  readonly side: "left" | "right";
  readonly pivotX: number;
  readonly pivotZ: number;
  readonly tipX: number;
  readonly tipZ: number;
}

/** What one seat's player can see on a given tick. */
export interface SeatView {
  readonly tick: number;
  /** Live balls on the playfield surface, in world x/z. */
  readonly balls: readonly BallView[];
  /** This seat's own flippers. */
  readonly flippers: readonly FlipperView[];
  /** A ball sits in this seat's shooter and accepts a manual launch. */
  readonly shooterReady: boolean;
}

type Side = "left" | "right";

/** Small deterministic generator so a seeded match plays the same way. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function segmentDistance(x: number, z: number, flipper: FlipperView): number {
  const dx = flipper.tipX - flipper.pivotX,
    dz = flipper.tipZ - flipper.pivotZ;
  const lengthSquared = dx * dx + dz * dz;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((x - flipper.pivotX) * dx + (z - flipper.pivotZ) * dz) /
              lengthSquared,
          ),
        );
  return Math.hypot(x - flipper.pivotX - t * dx, z - flipper.pivotZ - t * dz);
}

/**
 * One computer-controlled seat. Every tick it reads the seat's view and
 * returns the button state it is holding, exactly like a person's device.
 * Decisions depend only on the view, the level and the seed.
 */
export class ComputerPlayer {
  private readonly skill: Skill;
  private readonly random: () => number;
  private readonly pressAt: Record<Side, number | null> = {
    left: null,
    right: null,
  };
  private readonly releaseAt: Record<Side, number> = { left: -1, right: -1 };
  private readonly readyAt: Record<Side, number> = { left: 0, right: 0 };
  /** Ticks during which a missed side does not reconsider the same ball. */
  private readonly ignoreUntil: Record<Side, number> = { left: 0, right: 0 };
  private launchRelease: number | null = null;
  private launchWait: number | null = null;
  constructor(
    readonly player: PlayerId,
    readonly level: ComputerLevel,
    seed: number,
  ) {
    this.skill = SKILLS[level];
    this.random = mulberry32((seed ^ Math.imul(player, 0x9e3779b1)) >>> 0);
  }

  /** Forget held buttons, e.g. after a pause released every input. */
  reset(): void {
    for (const side of ["left", "right"] as const) {
      this.pressAt[side] = null;
      this.releaseAt[side] = -1;
      this.readyAt[side] = 0;
      this.ignoreUntil[side] = 0;
    }
    this.launchRelease = null;
    this.launchWait = null;
  }

  decide(view: SeatView): Actions {
    const tick = view.tick;
    for (const side of ["left", "right"] as const) this.plan(side, view);
    return {
      left: this.holding("left", tick),
      right: this.holding("right", tick),
      launch: this.launch(view),
    };
  }

  private plan(side: Side, view: SeatView): void {
    const tick = view.tick;
    if (this.pressAt[side] !== null && tick >= this.pressAt[side]) {
      this.releaseAt[side] = tick + HOLD_TICKS;
      this.readyAt[side] = this.releaseAt[side] + RECOVER_TICKS;
      this.pressAt[side] = null;
    }
    if (
      this.pressAt[side] !== null ||
      tick < this.readyAt[side] ||
      tick < this.ignoreUntil[side] ||
      !this.threatened(side, view)
    )
      return;
    if (this.random() < this.skill.missChance) {
      // A miss lets this approach go by entirely, as a late person would.
      this.ignoreUntil[side] = tick + HOLD_TICKS + RECOVER_TICKS;
      return;
    }
    this.pressAt[side] = tick + this.skill.reactionTicks;
  }

  private holding(side: Side, tick: number): boolean {
    return tick < this.releaseAt[side];
  }

  /** A ball will reach this side's flippers within the anticipated time. */
  private threatened(side: Side, view: SeatView): boolean {
    const reach = CONTACT_RADIUS + this.skill.margin;
    const flippers = view.flippers.filter((f) => f.side === side);
    return view.balls.some((ball) =>
      flippers.some((flipper) => {
        // Sample the path so a fast ball cannot step over the strike zone.
        for (let step = 0; step <= 4; step++) {
          const t = (this.skill.lookaheadSeconds * step) / 4;
          if (
            segmentDistance(
              ball.x + ball.vx * t,
              ball.z + ball.vz * t,
              flipper,
            ) < reach
          )
            return true;
        }
        return false;
      }),
    );
  }

  private launch(view: SeatView): boolean {
    const tick = view.tick;
    if (this.launchRelease !== null) {
      if (tick < this.launchRelease) return true;
      this.launchRelease = null;
      return false;
    }
    if (!view.shooterReady) {
      this.launchWait = null;
      return false;
    }
    // Take a moment to aim, then pull the plunger a varying distance.
    this.launchWait ??= tick + this.skill.reactionTicks * 2;
    if (tick < this.launchWait) return false;
    this.launchWait = null;
    const [low, high] = LAUNCH_HOLD_SECONDS;
    const seconds = low + (high - low) * this.random();
    this.launchRelease =
      tick + Math.max(1, Math.round(seconds * TICKS_PER_SECOND));
    return true;
  }
}
