import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { ComputerLevel, ComputerPlayer } from "../src/ai/computer-player";
import { seatView } from "../src/ai/seat-view";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import type { PlayerId } from "../src/core/scoring";
import { TICKS_PER_SECOND } from "../src/core/clock";

beforeAll(async () => {
  await RAPIER.init();
});

const SEAT: PlayerId = 1;
const TRIALS = 24;

/**
 * Rolls seat 1's live ball at its flippers from a spread of positions and
 * speeds, then lets the seat (idle or a computer level) defend for 2.5 s.
 * Placing the ball is a test fixture; the defence itself only presses the
 * seat's controls. Returns whether the ball drained at seat 1.
 */
function defend(level: ComputerLevel | null, trial: number): boolean {
  const game = new GameSimulation(null, 4, 144);
  try {
    const computer = level ? new ComputerPlayer(SEAT, level, trial) : null;
    const held = { left: false, right: false, launch: false };
    game.start();
    while (game.rules.inventory.get("base-1").state !== "live") game.step();
    const ball = game.getBallBodies().find((b) => b.id === "base-1")!.body;
    const frame = cornerFrame(SEAT);
    const s = -0.12 + (0.24 * ((trial * 7919) % 97)) / 96;
    const u = 0.42 + (0.1 * ((trial * 31) % 11)) / 10;
    const speed = 0.4 + (1.2 * ((trial * 13) % 17)) / 16;
    ball.setTranslation(cornerPoint(frame, u, s, 0.0135), true);
    ball.setLinvel(
      {
        x: -frame.inward.x * speed - frame.right.x * s,
        y: -frame.inward.y * speed,
        z: -frame.inward.z * speed - frame.right.z * s,
      },
      true,
    );
    ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
    const end = game.rules.match.tick + 2.5 * TICKS_PER_SECOND;
    while (game.rules.match.tick < end) {
      if (computer) {
        const actions = computer.decide(seatView(game, SEAT));
        for (const action of ["left", "right", "launch"] as const)
          if (actions[action] !== held[action]) {
            game.setAction(SEAT, action, actions[action]);
            held[action] = actions[action];
          }
      }
      game.step();
    }
    return game.rules.ledger
      .history()
      .some((entry) => entry.reason === "drain" && entry.player === SEAT);
  } finally {
    game.dispose();
  }
}

function drains(level: ComputerLevel | null): number {
  let count = 0;
  for (let trial = 0; trial < TRIALS; trial++)
    if (defend(level, trial)) count++;
  return count;
}

describe("computer players defend their corner physically", () => {
  it("saves more balls than idle flippers, and Hard more than Easy", () => {
    const idle = drains(null);
    const easy = drains(ComputerLevel.Easy);
    const hard = drains(ComputerLevel.Hard);
    expect(idle).toBeGreaterThanOrEqual(TRIALS / 2);
    expect(hard).toBeLessThan(easy);
    expect(easy).toBeLessThan(idle);
    expect(hard).toBeLessThanOrEqual(idle / 2);
  }, 600000);
});
