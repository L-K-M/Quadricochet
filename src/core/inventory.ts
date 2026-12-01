export type BallState =
  | "trough"
  | "shooter"
  | "live"
  | "capturing"
  | "locked"
  | "ejecting"
  | "draining"
  | "retired";
export interface BallToken {
  readonly id: string;
  readonly base: boolean;
  state: BallState;
}
interface CaptureReservation {
  ballId: string;
  extras: number;
}
const allowed: Record<BallState, readonly BallState[]> = {
  trough: ["shooter"],
  shooter: ["live"],
  live: ["capturing", "draining"],
  capturing: ["locked", "live"],
  locked: ["ejecting"],
  ejecting: ["live"],
  draining: ["trough", "retired"],
  retired: [],
};

/** Owns inventory capacity and capture reservations, independently of scoring. */
export class Inventory {
  private readonly tokens = new Map<string, BallToken>();
  private readonly captures = new Map<string, CaptureReservation>();
  private nextExtra = 1;
  private readonly lastTransition = new Map<
    string,
    { from: BallState; to: BallState }
  >();
  constructor(baseCount = 4) {
    if (!Number.isInteger(baseCount) || baseCount < 1 || baseCount > 4)
      throw new RangeError("Invalid base count");
    for (let i = 1; i <= baseCount; i++)
      this.tokens.set(`base-${i}`, {
        id: `base-${i}`,
        base: true,
        state: "trough",
      });
  }
  /** Detached, stable-order state for the eventual versioned replay snapshot. */
  replayState() {
    const byId = (
      [a]: readonly [string, unknown],
      [b]: readonly [string, unknown],
    ) => (a < b ? -1 : a > b ? 1 : 0);
    return {
      tokens: [...this.tokens].sort(byId).map(([, token]) => ({ ...token })),
      captures: [...this.captures]
        .sort(byId)
        .map(([id, reservation]) => ({ id, ...reservation })),
      nextExtra: this.nextExtra,
      lastTransitions: [...this.lastTransition]
        .sort(byId)
        .map(([id, transition]) => ({ id, ...transition })),
    };
  }
  /** Reversible checkpoint for one synchronous recovery transaction. */
  recoveryCheckpoint(): () => void {
    const tokens = [...this.tokens].map(
      ([id, token]) => [id, { ...token }] as const,
    );
    const captures = [...this.captures].map(
      ([id, reservation]) => [id, { ...reservation }] as const,
    );
    const transitions = [...this.lastTransition].map(
      ([id, transition]) => [id, { ...transition }] as const,
    );
    const nextExtra = this.nextExtra;
    let restored = false;
    return () => {
      if (restored) throw new Error("Inventory checkpoint already restored");
      restored = true;
      this.tokens.clear();
      for (const [id, token] of tokens) this.tokens.set(id, { ...token });
      this.captures.clear();
      for (const [id, reservation] of captures)
        this.captures.set(id, { ...reservation });
      this.lastTransition.clear();
      for (const [id, transition] of transitions)
        this.lastTransition.set(id, { ...transition });
      this.nextExtra = nextExtra;
    };
  }
  get(id: string): Readonly<BallToken> {
    const token = this.tokens.get(id);
    if (!token) throw new Error(`Unknown ball ${id}`);
    return { ...token };
  }
  get count(): number {
    return (
      [...this.tokens.values()].filter((t) => t.state !== "retired").length +
      [...this.captures.values()].reduce((n, r) => n + r.extras, 0)
    );
  }
  transition(id: string, from: BallState, to: BallState): boolean {
    const token = this.tokens.get(id);
    if (!token) throw new Error(`Unknown ball ${id}`);
    const last = this.lastTransition.get(id);
    if (token.state === to && last?.from === from && last.to === to)
      return false;
    if (from === "capturing" || to === "capturing" || to === "locked")
      throw new Error("Capture transitions require reservation API");
    if (token.state !== from || !allowed[from].includes(to))
      throw new Error(`Invalid transition ${token.state}: ${from} → ${to}`);
    if (
      (to === "retired" && token.base) ||
      (from === "draining" && to === "trough" && !token.base)
    )
      throw new Error("Invalid drain destination");
    token.state = to;
    this.lastTransition.set(id, { from, to });
    return true;
  }
  recover(id: string): void {
    const token = this.tokens.get(id);
    if (!token || token.state === "retired")
      throw new Error("Cannot recover token");
    for (const [reservationId, reservation] of this.captures)
      if (reservation.ballId === id) this.captures.delete(reservationId);
    token.state = "trough";
    this.lastTransition.delete(id);
  }
  /** Release pending capture reservations when a match freezes at Results. */
  cancelPendingCaptures(): void {
    for (const reservation of this.captures.values()) {
      const token = this.tokens.get(reservation.ballId);
      if (token?.state === "capturing") token.state = "live";
      this.lastTransition.delete(reservation.ballId);
    }
    this.captures.clear();
  }
  /** Remove temporary tokens that have not physically launched. */
  retireUnlaunchedExtras(): string[] {
    const retired: string[] = [];
    for (const token of this.tokens.values())
      if (
        !token.base &&
        (token.state === "trough" || token.state === "shooter")
      ) {
        token.state = "retired";
        this.lastTransition.delete(token.id);
        retired.push(token.id);
      }
    return retired;
  }
  reserveCapture(
    reservationId: string,
    ballId: string,
    second: boolean,
  ): boolean {
    if (this.captures.has(reservationId)) return false;
    const ball = this.tokens.get(ballId);
    if (!ball || ball.state !== "live") return false;
    const unreservedLive = [...this.tokens.values()].filter(
      (t) => t.state === "live",
    ).length;
    const extras = second ? 2 : 0;
    const allocatedExtras =
      [...this.tokens.values()].filter((t) => !t.base && t.state !== "retired")
        .length +
      [...this.captures.values()].reduce(
        (n, reservation) => n + reservation.extras,
        0,
      );
    if (
      unreservedLive - 1 < 2 ||
      this.count + extras > 8 ||
      allocatedExtras + extras > 4
    )
      return false;
    ball.state = "capturing";
    this.lastTransition.delete(ballId);
    this.captures.set(reservationId, { ballId, extras });
    return true;
  }
  abortCapture(reservationId: string): boolean {
    const reservation = this.captures.get(reservationId);
    if (!reservation) return false;
    this.tokens.get(reservation.ballId)!.state = "live";
    this.lastTransition.delete(reservation.ballId);
    this.captures.delete(reservationId);
    return true;
  }
  commitCapture(reservationId: string): string[] {
    const reservation = this.captures.get(reservationId);
    if (!reservation) throw new Error("Unknown reservation");
    this.tokens.get(reservation.ballId)!.state = "locked";
    this.lastTransition.delete(reservation.ballId);
    this.captures.delete(reservationId);
    const extras: string[] = [];
    for (let i = 0; i < reservation.extras; i++) {
      const id = `extra-${this.nextExtra++}`;
      this.tokens.set(id, { id, base: false, state: "trough" });
      extras.push(id);
    }
    return extras;
  }
  /** Development-only: allocate one temporary token directly. */
  debugExtra(): string {
    const id = `extra-${this.nextExtra++}`;
    this.tokens.set(id, { id, base: false, state: "trough" });
    return id;
  }
}
