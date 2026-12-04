import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { MATCH_TICKS } from "../src/core/clock";
import type { PlayerId } from "../src/core/scoring";

interface Options {
  seed: number;
  ticks: number;
  balls: number;
}
function options(args: string[]): Options {
  const result: Options = { seed: 144, ticks: 432000, balls: 8 };
  const seen = new Set<string>();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i],
      raw = args[i + 1];
    if (
      !["--seed", "--ticks", "--balls"].includes(key) ||
      seen.has(key) ||
      !raw ||
      !/^\d+$/.test(raw)
    )
      throw new Error(`Invalid soak option ${key}`);
    seen.add(key);
    const value = Number(raw);
    if (
      !Number.isSafeInteger(value) ||
      (key === "--seed" && value > 0xffffffff) ||
      (key === "--ticks" && (value < 1 || value > 10000000)) ||
      (key === "--balls" && (value < 1 || value > 8))
    )
      throw new Error(`Invalid value for ${key}`);
    result[key.slice(2) as keyof Options] = value;
  }
  return result;
}

async function main(): Promise<void> {
  const config = options(process.argv.slice(2));
  await RAPIER.init();
  // Short CI samples use all four competitive shooters so eight tokens can
  // actually become live. Longer endurance runs retain the indefinite practice
  // fixture and its single-seat recirculation behavior.
  const pressure = config.ticks <= MATCH_TICKS;
  const game = pressure
    ? new GameSimulation(null, 4, config.seed)
    : new GameSimulation(1, 4, config.seed);
  // Tokens that reached open play. Balls drain within seconds of launch,
  // so a short pressure sample rarely holds every requested ball in play at
  // once; it must still launch every one of them. Endurance runs keep the
  // simultaneous requirement.
  const launched = new Set<string>();
  let peakLive = 0,
    peakTokens = 0,
    ticksAtRequestedLoad = 0;
  try {
    game.start();
    const players: PlayerId[] = pressure ? [1, 2, 3, 4] : [1];
    if (config.balls > 4)
      for (let i = 0; i < config.balls - 4; i++)
        game.debugExtra(players[i % players.length]);
    for (let tick = 0; tick < config.ticks; tick++) {
      for (const player of players) {
        game.setAction(player, "left", (tick + player * 37) % 211 < 31);
        game.setAction(player, "right", (tick + player * 67) % 269 < 37);
      }
      const completed = game.step();
      const normalPressureFinish =
        pressure &&
        tick + 1 === MATCH_TICKS &&
        game.rules.match.phase === "results";
      if (
        !completed ||
        (game.rules.match.phase !== "running" && !normalPressureFinish)
      )
        throw new Error(
          `Soak stopped at tick ${tick}: ${game.faultMessage ?? game.rules.match.phase}`,
        );
      if (
        game.rules.match.phase === "running" &&
        game.rules.inventory.count < config.balls
      )
        game.debugExtra(
          pressure ? (((Math.floor(tick / 240) % 4) + 1) as PlayerId) : 1,
        );
      if (game.recoveryLog.length)
        throw new Error(
          `Recovery at tick ${tick}: ${JSON.stringify(game.recoveryLog.at(-1))}`,
        );
      const inventory = game.rules.inventory.replayState().tokens;
      const ids = new Set(inventory.map((token) => token.id));
      const bodies = game.getBallBodies();
      const bodyIds = new Set(bodies.map((ball) => ball.id));
      if (
        ids.size !== inventory.length ||
        game.rules.inventory.count > 8 ||
        bodyIds.size !== bodies.length ||
        bodies.some((ball) => !ids.has(ball.id)) ||
        inventory.some(
          (token) =>
            [
              "shooter",
              "live",
              "capturing",
              "locked",
              "ejecting",
              "draining",
            ].includes(token.state) && !bodyIds.has(token.id),
        )
      )
        throw new Error(`Ball inventory invariant failed at tick ${tick}`);
      peakTokens = Math.max(peakTokens, game.rules.inventory.count);
      const live = inventory.filter((token) => token.state === "live").length;
      for (const token of inventory)
        if (token.state === "live") launched.add(token.id);
      peakLive = Math.max(peakLive, live);
      if (live >= config.balls) ticksAtRequestedLoad++;
      for (const ball of bodies) {
        const p = ball.body.translation(),
          v = ball.body.linvel(),
          w = ball.body.angvel();
        if (
          ![p.x, p.y, p.z, v.x, v.y, v.z, w.x, w.y, w.z].every(
            Number.isFinite,
          ) ||
          Math.abs(p.x) > 1.24 ||
          Math.abs(p.z) > 0.72 ||
          p.y > 0.48 ||
          p.y < -1
        )
          throw new Error(`Escaped or invalid ball ${ball.id} at tick ${tick}`);
      }
    }
    const report = {
      kind: "headless-physical-soak",
      ...config,
      mode: pressure ? "four-shooter-pressure" : "practice-endurance",
      finalTick: game.rules.match.tick,
      finalPhase: game.rules.match.phase,
      launched: launched.size,
      peakLive,
      peakTokens,
      ticksAtRequestedLoad,
      recoveries: game.recoveryLog.length,
    };
    process.stdout.write(`${JSON.stringify(report)}\n`);
    if (pressure && launched.size < config.balls)
      throw new Error(
        `Only ${launched.size} balls reached play; requested ${config.balls}`,
      );
    if (!pressure && peakLive < config.balls)
      throw new Error(
        `Only ${peakLive} simultaneous live balls observed; requested ${config.balls}`,
      );
  } finally {
    game.dispose();
  }
}
main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
