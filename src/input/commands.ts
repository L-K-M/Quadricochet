import type { PlayerId } from "../core/scoring";
export type Action = "left" | "right" | "launch";
export interface InputCommand {
  readonly tick: number;
  readonly sequence: number;
  readonly player: PlayerId;
  readonly action: Action;
  readonly pressed: boolean;
}
interface Observed {
  player: PlayerId;
  action: Action;
  pressed: boolean;
  time: number;
  order: number;
}
/** Observations are assigned to the next unsimulated tick and may be recorded verbatim. */
export class CommandQueue {
  private observations: Observed[] = [];
  private order = 0;
  private sequence = 0;
  observe(
    player: PlayerId,
    action: Action,
    pressed: boolean,
    time: number,
  ): void {
    if (!Number.isFinite(time))
      throw new RangeError("Invalid observation time");
    this.observations.push({
      player,
      action,
      pressed,
      time,
      order: this.order++,
    });
  }
  consume(
    tick: number,
    baseline: readonly InputCommand[] = [],
  ): InputCommand[] {
    if (!Number.isSafeInteger(tick) || tick < 0)
      throw new RangeError("Invalid tick");
    if (baseline.some((command) => command.tick !== tick))
      throw new RangeError("Baseline belongs to another tick");
    const pending = this.observations;
    this.observations = [];
    pending.sort((a, b) => a.time - b.time || a.order - b.order);
    return [...baseline, ...pending].map(({ player, action, pressed }) => ({
      tick,
      sequence: this.sequence++,
      player,
      action,
      pressed,
    }));
  }
  clear(): void {
    this.observations = [];
  }
}
