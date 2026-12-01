import { MATCH_TICKS, TickClock } from "./clock";
import type { PlayerId } from "./scoring";
export type MatchPhase =
  "ready" | "running" | "paused" | "results" | "abandoned";
export interface AbandonedMatch {
  outcome: "abandoned";
  tick: number;
  winners: [];
}
/** Seeded Fisher-Yates order; rematches rotate the same permutation. */
export function openingOrder(seed: number, rotation: number): PlayerId[] {
  if (
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    !Number.isInteger(rotation) ||
    rotation < 0 ||
    rotation > 3
  )
    throw new RangeError("Invalid opening seed or rotation");
  let state = seed >>> 0;
  const players: PlayerId[] = [1, 2, 3, 4];
  for (let i = 3; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 0x100000000) * (i + 1));
    [players[i], players[j]] = [players[j], players[i]];
  }
  return players.slice(rotation).concat(players.slice(0, rotation));
}
/** Fixed tick lifecycle; the caller performs launch and physics during each active tick. */
export class MatchClock {
  readonly clock = new TickClock();
  private phaseValue: MatchPhase = "ready";
  private readonly order: PlayerId[];
  constructor(
    readonly practice: boolean,
    rotation = 0,
    seed = 0,
    private readonly onResults: () => void = () => {},
  ) {
    this.order = openingOrder(seed, rotation);
  }
  get phase(): MatchPhase {
    return this.phaseValue;
  }
  get tick(): number {
    return this.clock.tick;
  }
  replayState() {
    return {
      practice: this.practice,
      phase: this.phaseValue,
      openingOrder: [...this.order],
      clock: this.clock.replayState(),
    };
  }
  /** Invoke when the first physical launch occurs. */
  start(): void {
    if (this.phaseValue !== "ready") throw new Error("Match is not ready");
    this.phaseValue = "running";
  }
  pause(): void {
    if (this.phaseValue === "running") this.phaseValue = "paused";
  }
  resume(): void {
    if (this.phaseValue !== "paused") throw new Error("Match is not paused");
    if (!this.practice && this.clock.tick === MATCH_TICKS) this.finish();
    else this.phaseValue = "running";
  }
  /** Finalize an unfinished competitive match without assigning a winner. */
  abandon(): AbandonedMatch | null {
    if (
      this.practice ||
      this.phaseValue === "results" ||
      this.phaseValue === "abandoned"
    )
      return null;
    if (this.tick >= MATCH_TICKS) {
      this.finish();
      return null;
    }
    this.phaseValue = "abandoned";
    return { outcome: "abandoned", tick: this.tick, winners: [] };
  }
  step(
    runTick: (tick: number, opening: PlayerId | null) => void | false,
  ): boolean {
    if (this.phaseValue !== "running") return false;
    let opening: PlayerId | null = null;
    if (
      !this.practice &&
      this.clock.tick % 29 === 0 &&
      this.clock.tick / 29 < 4
    )
      opening = this.order[this.clock.tick / 29];
    if (runTick(this.clock.tick, opening) === false) {
      if (this.phase !== "paused")
        throw new Error("An incomplete tick must pause the match");
      return false;
    }
    this.clock.advance();
    if (
      !this.practice &&
      this.clock.tick === MATCH_TICKS &&
      this.phase === "running"
    )
      this.finish();
    return true;
  }
  private finish(): void {
    this.phaseValue = "results";
    this.onResults();
  }
}
