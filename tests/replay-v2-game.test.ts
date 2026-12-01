import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { BallSearchWatch } from "../src/core/ball-search";
import { CradleWatch } from "../src/core/cradle";
import { MATCH_TICKS } from "../src/core/clock";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { CanonicalStateWriter } from "../src/input/canonical-state";
import { encodeDiagnostic } from "../src/input/diagnostic-encoding";
import { sha256 } from "../src/input/sha256";
import { ReplayV2Recorder } from "../src/input/replay-v2-recorder";
import { ReplayV2Driver } from "../src/input/replay-v2-driver";
import type { ReplayV2 } from "../src/input/replay-v2";
import type { ReplayTarget } from "../src/input/replay-driver";

beforeAll(async () => {
  await RAPIER.init();
});
function hash(game: GameSimulation): string {
  return sha256(
    new CanonicalStateWriter()
      .blob(encodeDiagnostic(game.diagnosticState()))
      .blob(game.world.takeSnapshot())
      .bytes(),
  );
}
function prepared(): GameSimulation {
  const game = new GameSimulation();
  const blocker = game
    .getBallBodies()
    .find((ball) => ball.id === "base-2")!.body;
  blocker.setTranslation(
    cornerPoint(cornerFrame(1), 0.3, game.lanes[0].side * 0.26, 0.025),
    true,
  );
  blocker.setLinvel({ x: 0, y: 0, z: 0 }, true);
  game.start();
  const internal = game as unknown as {
    blockedLaunchSince: (number | null)[];
    pendingOpening: boolean[];
  };
  internal.blockedLaunchSince[0] = -3600;
  internal.pendingOpening[0] = true;
  return game;
}
it("replays a real shooter recovery between two command batches at the same tick", () => {
  const game = prepared();
  let r: ReplayV2;
  let final: string;
  try {
    const recorder = new ReplayV2Recorder({
      format: 2,
      purpose: "diagnostic",
      initialPhase: "running",
      practiceSeat: null,
      appVersion: "test",
      build: "test",
      engine: "test",
      tableHash: "a".repeat(64),
      rulesHash: "a".repeat(64),
      assetHash: "a".repeat(64),
      seed: 0,
      prngVersion: 1,
      mode: "competitive",
      baseCount: 4,
      microsteps: 4,
      tickRate: 240,
      inputVersion: 1,
      seats: [1, 2, 3, 4],
      rotation: 0,
      initialHash: hash(game),
    });
    recorder.append({
      type: "command",
      tick: 0,
      sequence: 0,
      player: 1,
      action: "launch",
      pressed: true,
    });
    game.setAction(1, "launch", true);
    expect(game.step()).toBe(false);
    recorder.append({ type: "attempt", tick: 0, outcome: "interrupted" });
    expect(game.rules.match.phase).toBe("paused");
    expect(game.recoveryLog).toHaveLength(1);
    game.pause();
    recorder.append({ type: "pause", tick: 0 });
    game.resume();
    recorder.append({ type: "resume", tick: 0 });
    recorder.append({
      type: "command",
      tick: 0,
      sequence: 1,
      player: 1,
      action: "launch",
      pressed: false,
    });
    game.setAction(1, "launch", false);
    expect(game.step()).toBe(true);
    recorder.append({ type: "attempt", tick: 0, outcome: "completed" });
    final = hash(game);
    r = recorder.finish(1, final);
  } finally {
    game.dispose();
  }
  const replayGame = prepared();
  try {
    const target: ReplayTarget = {
      get tick() {
        return replayGame.rules.match.tick;
      },
      stateHash: () => hash(replayGame),
      applyCommand: (c) => {
        replayGame.setAction(c.player, c.action, c.pressed);
        return undefined;
      },
      marker: (kind) => {
        if (kind === "pause") replayGame.pause();
        if (kind === "resume") {
          replayGame.resume();
        }
        return undefined;
      },
      step: () => replayGame.step(),
    };
    const driver = new ReplayV2Driver(JSON.stringify(r), r.header, target);
    expect(driver.advance()).toBe(true);
    expect(driver.done).toBe(true);
    expect(replayGame.recoveryLog).toHaveLength(1);
    expect(hash(replayGame)).toBe(final);
  } finally {
    replayGame.dispose();
  }
});

it("finalizes the same Results after a real post-physics recovery via resume or exit", () => {
  function preparedFinal() {
    const game = new GameSimulation();
    game.start();
    for (let i = 0; i < 400; i++) expect(game.step()).toBe(true);
    const ball = game
      .getBallBodies()
      .find((b) => game.rules.inventory.get(b.id).state === "live")!;
    const position = { x: 0, y: 0.1305, z: 0 };
    ball.body.setTranslation(position, true);
    ball.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    ball.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    while (game.rules.match.tick < MATCH_TICKS - 1)
      game.rules.match.clock.advance();
    const watch = new BallSearchWatch();
    for (let i = 0; i < 1200; i++) watch.sample(position, 0, false, false);
    const internal = game as unknown as {
      searches: Map<
        string,
        { watch: BallSearchWatch; cradle: CradleWatch; searchAt: number | null }
      >;
      balls: Map<string, { lane: number | null }>;
    };
    internal.balls.get(ball.id)!.lane = null;
    internal.searches.set(ball.id, {
      watch,
      cradle: new CradleWatch(),
      searchAt: MATCH_TICKS - 1 - 2400,
    });
    return game;
  }
  const resume = preparedFinal(),
    exit = preparedFinal();
  try {
    expect(resume.step()).toBe(true);
    expect(exit.step()).toBe(true);
    expect(resume.rules.match.phase).toBe("paused");
    expect(exit.rules.match.phase).toBe("paused");
    expect(resume.recoveryLog.at(-1)?.feature).toBe("live-search");
    expect(hash(resume)).toBe(hash(exit));
    resume.resume();
    expect(exit.abandon()).toBeNull();
    expect(resume.rules.match.phase).toBe("results");
    expect(exit.rules.match.phase).toBe("results");
    expect(hash(exit)).toBe(hash(resume));
  } finally {
    resume.dispose();
    exit.dispose();
  }
});
