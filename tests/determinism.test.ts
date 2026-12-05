import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { FixedAccumulator } from "../src/core/accumulator";
import { GameSimulation } from "../src/simulation/game";
import { diagnosticReplayHash } from "../src/simulation/diagnostic-replay";
import type { PlayerId } from "../src/core/scoring";

beforeAll(async () => {
  await RAPIER.init();
});

describe("recorded fixed-tick commands", () => {
  it("produce identical greybox body and score snapshots at 30, 60 and 120 Hz", () => {
    function run(hz: number): string {
      const game = new GameSimulation(null, 4, 144),
        scheduler = new FixedAccumulator();
      try {
        game.start();
        for (let frame = 0; frame <= 2 * hz; frame++) {
          const result = scheduler.frame((frame * 1000) / hz, () => {
            const tick = game.rules.match.tick;
            for (const player of [1, 2, 3, 4] as PlayerId[]) {
              const phase = (tick + player * 11) % 97;
              if (phase === 0) game.setAction(player, "left", true);
              if (phase === 17) game.setAction(player, "left", false);
              if (phase === 35) game.setAction(player, "right", true);
              if (phase === 50) game.setAction(player, "right", false);
            }
            game.step();
          });
          expect(result.performancePause).toBe(false);
        }
        expect(game.rules.match.tick).toBe(480);
        return JSON.stringify({
          tick: game.rules.match.tick,
          scores: ([1, 2, 3, 4] as PlayerId[]).map((p) =>
            game.rules.ledger.score(p),
          ),
          balls: [...game.getBallBodies()]
            .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
            .map(({ id, body, controller }) => ({
              id,
              controller,
              position: body.translation(),
              rotation: body.rotation(),
              velocity: body.linvel(),
              angularVelocity: body.angvel(),
            })),
          flippers: game.flippers.map((f) => ({
            id: f.id,
            position: f.physics.body.translation(),
            rotation: f.physics.body.rotation(),
          })),
          spinners: game.spinners.map((s) => ({
            rotation: s.body.rotation(),
            angularVelocity: s.body.angvel(),
          })),
        });
      } finally {
        game.dispose();
      }
    }
    const reference = run(30);
    expect(run(60)).toBe(reference);
    expect(run(120)).toBe(reference);
  }, 30000);

  it("do not depend on how the runtime rounds Math.atan2", () => {
    // Browsers and Node may round transcendental Math functions
    // differently in the last bit, so a recording made in one must not
    // diverge when replayed in the other. The hanging spinner blades
    // swing from the first tick, so their sampled angles always count.
    function run(): string {
      const game = new GameSimulation(1, 1, 144);
      try {
        game.start();
        for (let tick = 0; tick < 336; tick++) {
          if (tick === 132) game.setAction(1, "left", true);
          if (tick === 144) game.setAction(1, "left", false);
          game.step();
        }
        return diagnosticReplayHash(game);
      } finally {
        game.dispose();
      }
    }
    const reference = run();
    const atan2 = Math.atan2,
      bits = new DataView(new ArrayBuffer(8));
    // Moves a nonzero finite result one representable value away from zero.
    Math.atan2 = (y, x) => {
      const angle = atan2(y, x);
      if (!Number.isFinite(angle) || angle === 0) return angle;
      bits.setFloat64(0, angle);
      bits.setBigUint64(0, bits.getBigUint64(0) + 1n);
      return bits.getFloat64(0);
    };
    try {
      expect(run()).toBe(reference);
    } finally {
      Math.atan2 = atan2;
    }
  }, 60000);
});
