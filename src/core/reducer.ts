import { compareEventOrder, type EventOrderKey } from "./events";
import {
  attributeContacts,
  type Attribution,
  type Feature,
  type PlayerId,
  ScoreLedger,
} from "./scoring";

type Ordered<P extends EventOrderKey["priority"]> = Omit<
  EventOrderKey,
  "priority"
> & { priority: P };
export type GameEvent =
  | (Ordered<"flipper"> & {
      kind: "flipper";
      player: PlayerId;
      impulse: number;
    })
  | (Ordered<"score"> & {
      kind: "score";
      eventId: string;
      feature: Feature;
    })
  | (Ordered<"score"> & {
      kind: "latched-score";
      eventId: string;
      feature: "spinner" | "multiball";
      driver: PlayerId | null;
    })
  | (Ordered<"score"> & { kind: "rotor-contact"; impulse: number })
  | (Ordered<"score"> & { kind: "rotor-step" })
  | (Ordered<"drain"> & { kind: "drain"; eventId: string; defending: PlayerId })
  | (Ordered<"timer"> & { kind: "timer"; timerId: string })
  | (Ordered<"admission"> & { kind: "admission" })
  | (Ordered<"admission"> & { kind: "capture" });
export interface ReducerHandlers {
  timer?(id: string): void;
  drain?(ballId: string, defending: PlayerId, tick: number): void;
  admission?(ballId: string, featureId: string): void;
  capture?(ballId: string, featureId: string): boolean;
  rotor?(
    featureId: string,
    ballId: string,
    impulse: number,
    attribution: Attribution,
  ): void;
  rotorStep?(
    featureId: string,
    tick: number,
    microstep: number,
  ): { turns: number; driver: PlayerId | null };
  score?(
    featureId: string,
    ballId: string,
    tick: number,
    attribution: Attribution,
  ): boolean | { accepted: boolean; bonus?: "bank" };
}
interface BallRecord {
  attribution: Attribution;
  active: boolean;
}
/** One instance owns the current ball state and ledger for a session. */
export class EventReducer {
  private readonly balls = new Map<string, BallRecord>();
  private frozen = false;
  private readonly processedDrains = new Set<string>();
  private lastTimestamp: [number, number, number] | null = null;
  constructor(
    readonly ledger: ScoreLedger,
    private readonly handlers: ReducerHandlers = {},
  ) {}
  /** Reducer-owned state only; SessionRules snapshots the shared ledger. */
  replayState() {
    return {
      balls: [...this.balls]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([id, ball]) => ({
          id,
          active: ball.active,
          attribution: { ...ball.attribution },
        })),
      frozen: this.frozen,
      processedDrains: [...this.processedDrains].sort(),
      lastTimestamp: this.lastTimestamp ? [...this.lastTimestamp] : null,
    };
  }
  freeze(): void {
    this.frozen = true;
  }
  /** Recovery only changes ball activity; preserve every record for rollback. */
  recoveryCheckpoint(): () => void {
    const balls = [...this.balls].map(
      ([id, ball]) =>
        [
          id,
          { active: ball.active, attribution: { ...ball.attribution } },
        ] as const,
    );
    let restored = false;
    return () => {
      if (restored) throw new Error("Reducer checkpoint already restored");
      restored = true;
      this.balls.clear();
      for (const [id, ball] of balls)
        this.balls.set(id, {
          active: ball.active,
          attribution: { ...ball.attribution },
        });
    };
  }
  addBall(id: string, attribution: Attribution, active = true): void {
    if (!/^[A-Za-z0-9._:-]+$/.test(id)) throw new Error("Invalid ball ID");
    if (this.balls.has(id)) throw new Error("Duplicate ball");
    this.balls.set(id, { attribution: { ...attribution }, active });
  }
  suspend(id: string): void {
    const ball = this.balls.get(id);
    if (!ball || !ball.active) throw new Error("Ball is not active");
    ball.active = false;
  }
  reactivate(id: string, attribution?: Attribution): void {
    const ball = this.balls.get(id);
    if (!ball || ball.active) throw new Error("Ball is not inactive");
    ball.active = true;
    if (attribution) ball.attribution = { ...attribution };
  }
  attribution(id: string): Attribution {
    const ball = this.balls.get(id);
    if (!ball) throw new Error("Unknown ball");
    return { ...ball.attribution };
  }
  reduce(events: readonly GameEvent[]): void {
    if (this.frozen) return;
    const sorted = [...events].sort(compareEventOrder);
    for (const event of sorted) {
      if (event.kind === "capture" && !this.handlers.capture)
        throw new Error("Capture handler is not installed");
      if (
        event.kind !== "timer" &&
        event.kind !== "latched-score" &&
        event.kind !== "rotor-step" &&
        !this.balls.has(event.ballId)
      )
        throw new Error(`Unknown ball ${event.ballId}`);
    }
    if (sorted.length && this.lastTimestamp) {
      const first = sorted[0],
        [tick, microstep, fraction] = this.lastTimestamp;
      if (
        first.tick < tick ||
        (first.tick === tick && first.microstep < microstep) ||
        (first.tick === tick &&
          first.microstep === microstep &&
          first.hitFraction <= fraction)
      )
        throw new Error("Event bucket already reduced");
    }
    const processed = new Set<string>();
    const processedRotors = new Set<string>();
    const sampledRotors = new Set<string>();
    for (let i = 0; i < sorted.length; i++) {
      const event = sorted[i];
      if (event.kind === "timer") {
        this.handlers.timer?.(event.timerId);
        continue;
      }
      if (event.kind === "latched-score") {
        this.ledger.award(event.eventId, event.feature, event.driver);
        continue;
      }
      if (event.kind === "rotor-step") {
        const sampleId = `${event.tick}:${event.microstep}:${event.hitFraction}:${event.featureId}`;
        if (sampledRotors.has(sampleId)) continue;
        sampledRotors.add(sampleId);
        const result = this.handlers.rotorStep?.(
          event.featureId,
          event.tick,
          event.microstep,
        );
        if (result)
          for (let turn = 0; turn < result.turns; turn++)
            this.ledger.award(
              `${event.featureId}:${event.tick}:${event.microstep}:${turn}`,
              "spinner",
              result.driver,
            );
        continue;
      }
      const ball = this.balls.get(event.ballId);
      if (!ball) throw new Error(`Unknown ball ${event.ballId}`);
      if (!ball.active) continue;
      if (event.kind === "rotor-contact") {
        const bucket = `${event.tick}:${event.microstep}:${event.hitFraction}:${event.featureId}`;
        if (processedRotors.has(bucket)) continue;
        processedRotors.add(bucket);
        const candidates = sorted
          .filter(
            (other) =>
              other.kind === "rotor-contact" &&
              other.tick === event.tick &&
              other.microstep === event.microstep &&
              other.hitFraction === event.hitFraction &&
              other.featureId === event.featureId &&
              this.balls.get(other.ballId)?.active,
          )
          .sort(
            (a, b) =>
              (b as typeof event).impulse - (a as typeof event).impulse ||
              (a.ballId < b.ballId ? -1 : a.ballId > b.ballId ? 1 : 0),
          );
        const winner = candidates[0] as typeof event | undefined;
        if (winner)
          this.handlers.rotor?.(
            winner.featureId,
            winner.ballId,
            winner.impulse,
            this.attribution(winner.ballId),
          );
      } else if (event.kind === "flipper") {
        const bucket = `${event.tick}:${event.microstep}:${event.hitFraction}:${event.ballId}`;
        if (processed.has(bucket)) continue;
        processed.add(bucket);
        const contacts = [event];
        for (let j = i + 1; j < sorted.length; j++) {
          const other = sorted[j];
          if (
            other.tick !== event.tick ||
            other.microstep !== event.microstep ||
            other.hitFraction !== event.hitFraction ||
            other.kind !== "flipper"
          )
            break;
          if (other.ballId === event.ballId) contacts.push(other);
        }
        ball.attribution = attributeContacts(ball.attribution, contacts);
      } else if (event.kind === "score") {
        const outcome =
          this.handlers.score?.(event.featureId, event.ballId, event.tick, {
            ...ball.attribution,
          }) ?? true;
        const accepted =
          typeof outcome === "boolean" ? outcome : outcome.accepted;
        if (accepted) {
          this.ledger.award(
            event.eventId,
            event.feature,
            ball.attribution.controller,
          );
          if (typeof outcome !== "boolean" && outcome.bonus)
            this.ledger.award(
              `${event.eventId}:${outcome.bonus}`,
              outcome.bonus,
              ball.attribution.controller,
            );
        }
      } else if (event.kind === "drain") {
        if (this.processedDrains.has(event.eventId)) continue;
        this.handlers.drain?.(event.ballId, event.defending, event.tick);
        this.ledger.drain(event.eventId, event.defending, ball.attribution);
        this.processedDrains.add(event.eventId);
        ball.active = false;
      } else if (event.kind === "admission")
        this.handlers.admission?.(event.ballId, event.featureId);
      else if (this.handlers.capture?.(event.ballId, event.featureId))
        ball.active = false;
    }
    if (sorted.length) {
      const last = sorted[sorted.length - 1];
      this.lastTimestamp = [last.tick, last.microstep, last.hitFraction];
    }
  }
}
