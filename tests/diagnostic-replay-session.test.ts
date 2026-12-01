import { beforeAll, expect, it, vi } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import {
  DiagnosticReplaySession,
  diagnosticReplayHash,
  diagnosticReplayTarget,
} from "../src/simulation/diagnostic-replay";
import { ReplayV2Driver } from "../src/input/replay-v2-driver";
const identity = {
  appVersion: "test",
  build: "test",
  engine: "test",
  tableHash: "a".repeat(64),
  rulesHash: "b".repeat(64),
  assetHash: "c".repeat(64),
  inputVersion: 1,
  prngVersion: 1,
  microsteps: 4,
};
beforeAll(async () => {
  await RAPIER.init();
});
it("does not record a resume when the game remains paused", () => {
  const game = new GameSimulation(2, 1, 144),
    session = new DiagnosticReplaySession(game, identity);
  try {
    session.start();
    session.pause();
    vi.spyOn(game, "resume").mockImplementation(() => {});
    session.resume();
    expect(game.rules.match.phase).toBe("paused");
    session.end();
    expect(session.error).toBeNull();
    expect(
      session.replay!.events.filter((event) => event.type === "pause"),
    ).toHaveLength(1);
    expect(
      session.replay!.events.filter((event) => event.type === "resume"),
    ).toHaveLength(0);
  } finally {
    game.dispose();
  }
});
it("replays a physical feeder across pause and resume", () => {
  const game = new GameSimulation(2, 2, 144),
    session = new DiagnosticReplaySession(game, identity);
  try {
    session.start();
    for (let i = 0; i < 2000 && !game.isBallFeeding("base-2"); i++)
      expect(session.step()).toBe(true);
    expect(game.isBallFeeding("base-2")).toBe(true);
    session.pause();
    session.resume();
    for (let i = 0; i < 2000 && game.isBallFeeding("base-2"); i++)
      expect(session.step()).toBe(true);
    expect(game.isBallFeeding("base-2")).toBe(false);
    const expected = diagnosticReplayHash(game);
    session.end();
    expect(session.error).toBeNull();
    const player = new GameSimulation(2, 2, 144);
    try {
      const driver = new ReplayV2Driver(
        JSON.stringify(session.replay),
        identity,
        diagnosticReplayTarget(player),
      );
      while (!driver.done) expect(driver.advance()).toBe(true);
      expect(diagnosticReplayHash(player)).toBe(expected);
    } finally {
      player.dispose();
    }
  } finally {
    game.dispose();
  }
}, 30000);
it("records and replays an actual practice session with pause, reconnect and exit", () => {
  const game = new GameSimulation(2, 2, 144),
    session = new DiagnosticReplaySession(game, identity);
  try {
    session.pause();
    session.start();
    session.advance([
      { tick: 0, sequence: 0, player: 2, action: "left", pressed: true },
    ]);
    for (let i = 0; i < 29; i++) expect(session.step()).toBe(true);
    session.pause();
    session.pause();
    session.reconnect();
    session.resume();
    session.advance([
      { tick: 30, sequence: 1, player: 2, action: "left", pressed: false },
    ]);
    for (let i = 0; i < 29; i++) expect(session.step()).toBe(true);
    const expected = diagnosticReplayHash(game);
    session.end();
    expect(session.error).toBeNull();
    const replay = session.replay!;
    expect(replay.header.practiceSeat).toBe(2);
    expect(replay.events.filter((e) => e.type === "pause")).toHaveLength(1);
    const player = new GameSimulation(2, 2, 144);
    try {
      const driver = new ReplayV2Driver(
        JSON.stringify(replay),
        identity,
        diagnosticReplayTarget(player),
      );
      while (!driver.done) expect(driver.advance()).toBe(true);
      expect(driver.done).toBe(true);
      expect(diagnosticReplayHash(player)).toBe(expected);
    } finally {
      player.dispose();
    }
  } finally {
    game.dispose();
  }
});
it("records an abandonment before the opening countdown", () => {
  const game = new GameSimulation(null, 4, 144),
    session = new DiagnosticReplaySession(game, identity);
  try {
    session.end();
    expect(session.error).toBeNull();
    const replay = session.replay!;
    const player = new GameSimulation(null, 4, 144);
    try {
      const driver = new ReplayV2Driver(
        JSON.stringify(replay),
        identity,
        diagnosticReplayTarget(player),
      );
      expect(driver.done).toBe(true);
      expect(player.rules.match.phase).toBe("abandoned");
    } finally {
      player.dispose();
    }
  } finally {
    game.dispose();
  }
});
it("reports a recording limit without interrupting gameplay", () => {
  const game = new GameSimulation(),
    session = new DiagnosticReplaySession(game, identity);
  try {
    session.start();
    session.advance(
      Array.from({ length: 130 }, (_, sequence) => ({
        tick: 0,
        sequence,
        player: 1 as const,
        action: "left" as const,
        pressed: sequence % 2 === 0,
      })),
    );
    expect(session.error).toMatch(/too many events/);
    expect(game.diagnosticState().actions[0].left).toBe(false);
    expect(game.rules.match.phase).toBe("running");
    expect(session.step()).toBe(true);
    session.end();
    expect(session.replay).toBeNull();
  } finally {
    game.dispose();
  }
});

it("keeps gameplay running when recording setup fails", () => {
  const game = new GameSimulation(),
    session = new DiagnosticReplaySession(game, {
      ...identity,
      tableHash: "bad",
    });
  try {
    expect(session.error).toMatch(/header/);
    session.start();
    expect(session.step()).toBe(true);
    expect(game.rules.match.tick).toBe(1);
  } finally {
    game.dispose();
  }
});
it("records the game's actual rematch rotation", () => {
  const game = new GameSimulation(null, 4, 144, 2),
    session = new DiagnosticReplaySession(game, identity);
  try {
    session.end();
    expect(session.replay?.header.rotation).toBe(2);
    const player = new GameSimulation(null, 4, 144, 2);
    try {
      const driver = new ReplayV2Driver(
        JSON.stringify(session.replay),
        identity,
        diagnosticReplayTarget(player),
      );
      expect(driver.done).toBe(true);
      expect(player.rules.match.phase).toBe("abandoned");
    } finally {
      player.dispose();
    }
  } finally {
    game.dispose();
  }
});

it("reports direct lifecycle changes instead of publishing an incomplete replay", () => {
  const game = new GameSimulation(),
    session = new DiagnosticReplaySession(game, identity);
  try {
    session.start();
    game.pause();
    session.resume();
    expect(session.error).toMatch(/outside the recorder/);
    expect(game.rules.match.phase).toBe("running");
    session.end();
    expect(session.replay).toBeNull();
  } finally {
    game.dispose();
  }
});
it("rejects reentrant lifecycle changes during a command batch", () => {
  const game = new GameSimulation(),
    session = new DiagnosticReplaySession(game, identity);
  try {
    session.start();
    const command = {
      tick: 0,
      sequence: 0,
      player: 1 as const,
      action: "left" as const,
      get pressed() {
        session.pause();
        return true;
      },
    };
    expect(() => session.advance([command])).toThrow(/not reentrant/);
    expect(game.rules.match.phase).toBe("running");
    expect(game.rules.match.tick).toBe(0);
    expect(session.step()).toBe(true);
  } finally {
    game.dispose();
  }
});

it("does not publish a capture after a partially mutating simulation error", () => {
  const game = new GameSimulation(),
    session = new DiagnosticReplaySession(game, identity);
  try {
    session.start();
    game.step = () => {
      game.setAction(1, "left", true);
      throw new Error("partial tick failure");
    };
    expect(() => session.step()).toThrow("partial tick failure");
    expect(game.diagnosticState().actions[0].left).toBe(true);
    expect(session.error).toBe("partial tick failure");
    session.end();
    expect(session.replay).toBeNull();
  } finally {
    game.dispose();
  }
});

it.each(
  [false, true].flatMap((overflow) =>
    [false, true].flatMap((curb) =>
      [false, true].map((outlane) => [overflow, curb, outlane] as const),
    ),
  ),
)(
  "records the experimental hardware configuration (overflow=%s, curb=%s, outlane=%s) and reconstructs it for playback",
  (overflow, curb, outlane) => {
    const game = new GameSimulation(
      1,
      1,
      144,
      0,
      4,
      true,
      overflow,
      curb,
      outlane,
    );
    const session = new DiagnosticReplaySession(game, identity);
    const playback: GameSimulation[] = [];
    try {
      session.start();
      for (let i = 0; i < 20; i++) session.step();
      const expected = diagnosticReplayHash(game);
      session.end();
      const replay = session.replay!;
      expect(replay.header.experimentalService).toBe(true);
      expect(replay.header.experimentalOverflow).toBe(
        overflow ? true : undefined,
      );
      expect(replay.header.experimentalFeederCurb).toBe(
        curb ? true : undefined,
      );
      expect(replay.header.experimentalOutlane).toBe(
        outlane ? true : undefined,
      );
      const driver = new ReplayV2Driver(
        JSON.stringify(replay),
        identity,
        (header) => {
          const player = new GameSimulation(
            header.practiceSeat,
            header.baseCount,
            header.seed,
            header.rotation,
            header.microsteps,
            header.experimentalService === true,
            header.experimentalOverflow === true,
            header.experimentalFeederCurb === true,
            header.experimentalOutlane === true,
          );
          playback.push(player);
          return diagnosticReplayTarget(player);
        },
      );
      while (!driver.done) driver.advance();
      expect(diagnosticReplayHash(playback[0])).toBe(expected);
      const invalid = structuredClone(replay) as unknown as {
        header: Record<string, unknown>;
      };
      invalid.header.experimentalService = false;
      expect(
        () =>
          new ReplayV2Driver(JSON.stringify(invalid), identity, () => {
            throw new Error("invalid header accepted");
          }),
      ).toThrow("Invalid replay header");
      invalid.header.experimentalService = true;
      invalid.header.experimentalFeederCurb = false;
      expect(
        () =>
          new ReplayV2Driver(JSON.stringify(invalid), identity, () => {
            throw new Error("invalid curb configuration accepted");
          }),
      ).toThrow("Invalid replay header");
    } finally {
      for (const player of playback) player.dispose();
      game.dispose();
    }
  },
);

it("replays a sustained candidate-outlane game with its physical sump configuration", () => {
  const game = new GameSimulation(1, 1, 144, 0, 4, false, false, false, true);
  const session = new DiagnosticReplaySession(game, identity);
  let playback: GameSimulation | null = null;
  try {
    session.start();
    for (let i = 0; i < 600; i++) expect(session.step()).toBe(true);
    const expected = diagnosticReplayHash(game);
    session.end();
    expect(session.error).toBeNull();
    const driver = new ReplayV2Driver(
      JSON.stringify(session.replay),
      identity,
      (header) => {
        const result = new GameSimulation(
          header.practiceSeat,
          header.baseCount,
          header.seed,
          header.rotation,
          header.microsteps,
          header.experimentalService === true,
          header.experimentalOverflow === true,
          header.experimentalFeederCurb === true,
          header.experimentalOutlane === true,
        );
        playback = result;
        return diagnosticReplayTarget(result);
      },
    );
    while (!driver.done) driver.advance();
    expect(playback).not.toBeNull();
    expect(diagnosticReplayHash(playback!)).toBe(expected);
  } finally {
    if (playback) (playback as GameSimulation).dispose();
    game.dispose();
  }
}, 60000);
