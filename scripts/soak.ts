import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";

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
  // Practice has no match deadline. Base tokens and all collision bodies are
  // created by the real simulation; the development-only pressure fixture
  // recirculates four extra tokens through the same shooter queue after drains.
  const game = new GameSimulation(1, 4, config.seed);
  let peakLive = 0,
    peakTokens = 0,
    ticksAtRequestedLoad = 0;
  try {
    game.start();
    for (let i = 0; i < 4; i++) game.debugExtra(1);
    for (let tick = 0; tick < config.ticks; tick++) {
      game.setAction(1, "left", tick % 211 < 31);
      game.setAction(1, "right", (tick + 67) % 269 < 37);
      if (!game.step() || game.rules.match.phase !== "running")
        throw new Error(
          `Soak stopped at tick ${tick}: ${game.faultMessage ?? game.rules.match.phase}`,
        );
      if (game.rules.inventory.count < 8) game.debugExtra(1);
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
      peakLive,
      peakTokens,
      ticksAtRequestedLoad,
      recoveries: game.recoveryLog.length,
    };
    process.stdout.write(`${JSON.stringify(report)}\n`);
    if (peakLive < config.balls)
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
