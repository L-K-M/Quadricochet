import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { FixedAccumulator } from "../src/core/accumulator";
import type { PlayerId } from "../src/core/scoring";
import type { InputCommand } from "../src/input/commands";
import { ReplayDriver, type ReplayTarget } from "../src/input/replay-driver";
import { sha256 } from "../src/input/sha256";
import { encodeDiagnostic } from "../src/input/diagnostic-encoding";
import { CanonicalStateWriter } from "../src/input/canonical-state";
import type { Replay } from "../src/input/replay";
import { GameSimulation } from "../src/simulation/game";

beforeAll(async () => {
  await RAPIER.init();
});

// A diagnostic subset for this fixture only, not the required full-state hash.
function diagnosticHash(game: GameSimulation): string {
  const bytes = new CanonicalStateWriter()
    .blob(encodeDiagnostic(game.diagnosticState()))
    .blob(game.world.takeSnapshot())
    .bytes();
  return sha256(bytes);
}

it("returns detached diagnostic state without changing the simulation", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    game.start();
    expect(game.step()).toBe(true);
    const before = diagnosticHash(game),
      state = game.diagnosticState();
    state.flippers[0].state.body.position.x += 1;
    state.rules.inventory.tokens[0].state = "retired";
    state.lanes[0].plunger.body.position.x += 1;
    expect(diagnosticHash(game)).toBe(before);
  } finally {
    game.dispose();
  }
});

it("distinguishes applied force before the next physics step", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    game.start();
    expect(game.step()).toBe(true);
    const ball = game.getBallBodies()[0].body;
    const before = diagnosticHash(game);
    ball.addForce({ x: 1, y: 0, z: 0 }, true);
    expect(diagnosticHash(game)).not.toBe(before);
  } finally {
    game.dispose();
  }
});

it("plays identical recorded greybox inputs on 30, 60 and 120 Hz schedules", () => {
  const commands: InputCommand[] = [];
  for (let tick = 0; tick < 240; tick++)
    for (const player of [1, 2, 3, 4] as PlayerId[]) {
      const phase = (tick + player * 11) % 97;
      const action = phase === 0 || phase === 17 ? "left" : "right";
      if ([0, 17, 35, 50].includes(phase))
        commands.push({
          tick,
          sequence: commands.length,
          player,
          action,
          pressed: phase === 0 || phase === 35,
        });
    }
  const game = new GameSimulation(null, 4, 144);
  let initialHash: string, midpointHash: string, finalHash: string;
  try {
    game.start();
    initialHash = diagnosticHash(game);
    for (let tick = 0; tick < 240; tick++) {
      if (tick === 60) {
        game.pause();
        game.resume();
      }
      for (const command of commands.filter((item) => item.tick === tick))
        game.setAction(command.player, command.action, command.pressed);
      expect(game.step()).toBe(true);
      if (tick === 119) midpointHash = diagnosticHash(game);
    }
    finalHash = diagnosticHash(game);
  } finally {
    game.dispose();
  }
  const replay: Replay = {
    header: {
      format: 1,
      appVersion: "test",
      build: "diagnostic-test",
      engine: "rapier-0.21.0",
      tableHash: "a".repeat(64),
      rulesHash: "b".repeat(64),
      assetHash: "c".repeat(64),
      seed: 144,
      prngVersion: 1,
      mode: "competitive",
      baseCount: 4,
      microsteps: 4,
      tickRate: 240,
      inputVersion: 1,
      seats: [1, 2, 3, 4],
      rotation: 0,
      initialHash: initialHash!,
      finalTick: 240,
      finalHash: finalHash!,
    },
    commands,
    checkpoints: [{ tick: 120, hash: midpointHash! }],
    markers: [
      { tick: 60, kind: "pause" },
      { tick: 60, kind: "reconnect" },
      { tick: 60, kind: "resume" },
    ],
  };
  for (const hz of [30, 60, 120]) {
    const simulation = new GameSimulation(null, 4, 144);
    try {
      simulation.start();
      const seenMarkers: string[] = [];
      const target: ReplayTarget = {
        get tick() {
          return simulation.rules.match.tick;
        },
        stateHash: () => diagnosticHash(simulation),
        applyCommand: (command) => {
          simulation.setAction(command.player, command.action, command.pressed);
          return undefined;
        },
        marker: (kind) => {
          seenMarkers.push(kind);
          if (kind === "pause") simulation.pause();
          if (kind === "resume") simulation.resume();
          return undefined;
        },
        step: () => simulation.step(),
      };
      const driver = new ReplayDriver(
        JSON.stringify(replay),
        replay.header,
        target,
      );
      const scheduler = new FixedAccumulator();
      for (let frame = 0; frame <= hz; frame++) {
        const result = scheduler.frame((frame * 1000) / hz, () =>
          driver.advance(),
        );
        expect(result.performancePause).toBe(false);
      }
      expect(driver.done).toBe(true);
      expect(simulation.rules.match.tick).toBe(240);
      expect(seenMarkers).toEqual(["pause", "reconnect", "resume"]);
    } finally {
      simulation.dispose();
    }
  }
}, 30000);
