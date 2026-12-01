import type RAPIER from "@dimforge/rapier3d-compat";
import type { PlayerId } from "../core/scoring";
import {
  validateJunctionRequest,
  type JunctionRequest,
} from "../mechanisms/junction";
import { CrossoverController } from "./crossover-controller";
import { ForkController } from "./fork-controller";

type Ball = { id: string; body: RAPIER.RigidBody };
type Reservation = { ball: Ball; request: JunctionRequest; submitted: boolean };

/**
 * Laboratory upstream admission: reserve an inlet before moving its physical
 * fork. A full inlet selects the other fork branch. The caller still owns the
 * return track, safe feeder, and recovery; those are not implemented here.
 */
export class CrossoverForkRouter {
  private readonly slots = new Map<PlayerId, Reservation>();
  private exitCursor = 0;
  private abortCursor = 0;
  constructor(readonly crossover: CrossoverController) {}

  begin(
    fork: ForkController,
    ball: Ball,
    request: JunctionRequest,
    requested: "crossfire" | "return",
  ): "crossfire" | "return" {
    this.reconcileEvents();
    validateJunctionRequest(request);
    if (requested !== "crossfire" && requested !== "return")
      throw new RangeError("Invalid fork route");
    if (request.ballId !== ball.id || !ball.id)
      throw new Error("Fork request ball mismatch");
    if ([...this.slots.values()].some((slot) => slot.ball.id === ball.id))
      throw new Error("Ball already has an inlet reservation");
    const player = request.player;
    if (![1, 2, 3, 4].includes(player)) throw new RangeError("Invalid player");
    const route =
      requested === "crossfire" && !this.slots.has(player)
        ? "crossfire"
        : "return";
    const sx = player === 1 || player === 4 ? -1 : 1;
    const sz = player <= 2 ? -1 : 1;
    const crossSide: -1 | 1 = sx === sz ? 1 : -1;
    if (route === "crossfire")
      this.slots.set(player, {
        ball,
        request: { ...request },
        submitted: false,
      });
    try {
      fork.begin(
        ball,
        route === "crossfire" ? crossSide : crossSide === 1 ? -1 : 1,
      );
    } catch (error) {
      if (route === "crossfire") this.slots.delete(player);
      throw error;
    }
    return route;
  }

  /** Submit once the reserved body physically settles at its inlet stop. */
  submitSettled(player: PlayerId): boolean {
    this.reconcileEvents();
    const slot = this.slots.get(player);
    if (!slot || slot.submitted) return false;
    const sx = player === 1 || player === 4 ? -1 : 1;
    const sz = player <= 2 ? -1 : 1;
    const p = slot.ball.body.translation(),
      v = slot.ball.body.linvel();
    if (
      Math.hypot(p.x - sx * 0.16845, p.z - sz * 0.112) >= 0.012 ||
      p.y <= 0.22 ||
      p.y >= 0.26 ||
      Math.hypot(v.x, v.y, v.z) >= 0.05
    )
      return false;
    this.crossover.request(slot.request);
    slot.submitted = true;
    return true;
  }

  reservedBy(player: PlayerId): string | null {
    this.reconcileEvents();
    return this.slots.get(player)?.ball.id ?? null;
  }

  private reconcileEvents(): void {
    while (this.abortCursor < this.crossover.aborted.length) {
      const ballId = this.crossover.aborted[this.abortCursor++];
      for (const slot of this.slots.values())
        if (slot.ball.id === ballId) slot.submitted = false;
    }
    while (this.exitCursor < this.crossover.exits.length) {
      const ballId = this.crossover.exits[this.exitCursor++];
      for (const [player, slot] of this.slots)
        if (slot.submitted && slot.ball.id === ballId)
          this.slots.delete(player);
    }
  }
}
