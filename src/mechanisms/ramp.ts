export type RampSwitch = "entry" | "crest" | "commit" | "exit";
export type Route = "return" | "crossfire" | "lock";
interface Passage {
  stage: "entry" | "crest" | "commit";
  route: Route | null;
}
/** Tracks physical ordered switch transitions, one passage per ball. */
export class RampPassages {
  private readonly passages = new Map<string, Passage>();
  switch(
    ballId: string,
    feature: RampSwitch,
    validHeightAndDirection: boolean,
    route?: Route,
    reverse = false,
  ): { completed: boolean; route: Route | null } {
    if (reverse && validHeightAndDirection) {
      this.passages.delete(ballId);
      return { completed: false, route: null };
    }
    if (!validHeightAndDirection) return { completed: false, route: null };
    const passage = this.passages.get(ballId);
    if (feature === "entry") {
      this.passages.set(ballId, { stage: "entry", route: null });
      return { completed: false, route: null };
    }
    if (!passage) return { completed: false, route: null };
    if (feature === "crest" && passage.stage === "entry")
      passage.stage = "crest";
    else if (feature === "commit" && passage.stage === "crest") {
      if (!route) throw new Error("Route required at commit");
      passage.stage = "commit";
      passage.route = route;
    } else if (feature === "exit" && passage.stage === "commit") {
      if (route && route !== passage.route)
        throw new Error("Ramp exit does not match latched route");
      this.passages.delete(ballId);
      return { completed: passage.route !== "lock", route: passage.route };
    }
    return { completed: false, route: null };
  }
  /** The ball's open passage stage, or null when it has none. */
  stage(ballId: string): Passage["stage"] | null {
    return this.passages.get(ballId)?.stage ?? null;
  }
  cancel(ballId: string): void {
    this.passages.delete(ballId);
  }
  /** Passages in ball ID order, for replay state. */
  replayState() {
    return [...this.passages]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([ballId, passage]) => ({ ballId, ...passage }));
  }
}
