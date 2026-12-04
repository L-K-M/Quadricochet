import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { ComputerLevel, ComputerPlayer } from "../src/ai/computer-player";
import { seatView } from "../src/ai/seat-view";
import { crownHeight } from "../src/table/crown";
import { TICKS_PER_SECOND } from "../src/core/clock";
import type { PlayerId } from "../src/core/scoring";

beforeAll(async () => {
  await RAPIER.init();
});

type Point = { x: number; z: number };
/** Between two shooter-lane exits at a side midpoint, bay included. */
const atSideMidpoint = (p: Point) =>
  Math.abs(p.x) > 0.82 && Math.abs(p.z) < 0.1;
/** Against the top or bottom rail near its midpoint. */
const atRailMidpoint = (p: Point) =>
  Math.abs(p.x) < 0.12 && Math.abs(p.z) > 0.6;
/** Slower than this, a ball counts as settled. */
const SETTLED_SPEED = 0.08;

/**
 * Places the live base-1 ball at rest on the crown and runs the table.
 * Returns where it ended if it is still live and parked at a midpoint.
 */
function parkedAfterRelease(start: Point, seconds: number): string | null {
  const game = new GameSimulation(null, 4, 144);
  try {
    game.start();
    while (game.rules.inventory.get("base-1").state !== "live") game.step();
    const ball = game.getBallBodies().find((b) => b.id === "base-1")!.body;
    const { x, z } = start;
    ball.setTranslation({ x, y: crownHeight(x, z) + 0.0136, z }, true);
    ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (let t = 0; t < seconds * TICKS_PER_SECOND; t++) {
      game.step();
      if (game.rules.inventory.get("base-1").state !== "live") return null;
    }
    const p = ball.translation();
    return atSideMidpoint(p) || atRailMidpoint(p)
      ? `(${x}, ${z}) -> (${p.x.toFixed(3)}, ${p.z.toFixed(3)})`
      : null;
  } finally {
    game.dispose();
  }
}

describe("table midpoints", () => {
  it("do not hold a ball rolling down the crown's side ridge", () => {
    const parked = [-0.7, -0.6, 0.6, 0.7]
      .flatMap((x) =>
        [-0.03, 0, 0.03].map((z) => parkedAfterRelease({ x, z }, 6)),
      )
      .filter((end) => end !== null);
    expect(parked).toEqual([]);
  }, 120_000);

  it("do not hold a ball settled against the top or bottom rail", () => {
    const parked = [
      { x: 0, z: 0.64 },
      { x: 0.03, z: 0.64 },
      { x: 0, z: -0.64 },
      { x: -0.05, z: -0.64 },
    ]
      .map((start) => parkedAfterRelease(start, 10))
      .filter((end) => end !== null);
    expect(parked).toEqual([]);
  }, 120_000);

  it("let launched balls reach play in a four-computer match", () => {
    const game = new GameSimulation(null, 4, 144);
    try {
      const players = ([1, 2, 3, 4] as PlayerId[]).map(
        (player) => new ComputerPlayer(player, ComputerLevel.Normal, player),
      );
      const held = players.map(() => ({
        left: false,
        right: false,
        launch: false,
      }));
      game.start();
      let samples = 0,
        parked = 0;
      for (let t = 0; t < 30 * TICKS_PER_SECOND; t++) {
        for (const computer of players) {
          const actions = computer.decide(seatView(game, computer.player));
          for (const action of ["left", "right", "launch"] as const)
            if (actions[action] !== held[computer.player - 1][action]) {
              game.setAction(computer.player, action, actions[action]);
              held[computer.player - 1][action] = actions[action];
            }
        }
        game.step();
        if (t % 24 !== 0) continue;
        for (const ball of game.getBallBodies()) {
          if (game.rules.inventory.get(ball.id).state !== "live") continue;
          samples++;
          const p = ball.body.translation(),
            v = ball.body.linvel();
          if (
            Math.hypot(v.x, v.y, v.z) < SETTLED_SPEED &&
            (atSideMidpoint(p) || atRailMidpoint(p))
          )
            parked++;
        }
      }
      const drains = game.rules.ledger
        .history()
        .filter((entry) => entry.reason === "drain").length;
      // Before the throat plugs nearly every launch ended parked between
      // two lane exits, and no ball drained within a minute.
      expect(samples).toBeGreaterThan(0);
      expect(parked / samples).toBeLessThan(0.05);
      expect(drains).toBeGreaterThanOrEqual(8);
    } finally {
      game.dispose();
    }
  }, 180_000);
});
