import { performance } from "node:perf_hooks";
import { cpus, platform, arch } from "node:os";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import type { PlayerId } from "../src/core/scoring";

function readOptions(args: string[]): {
  ticks: number;
  seed: number;
  microsteps: number;
} {
  const values = { ticks: 2400, seed: 144, microsteps: 4 };
  for (let i = 0; i < args.length; i += 2) {
    const name = args[i],
      raw = args[i + 1];
    if (
      (name !== "--ticks" && name !== "--seed" && name !== "--microsteps") ||
      !raw ||
      !/^\d+$/.test(raw)
    )
      throw new Error(`Invalid option ${name}`);
    const value = Number(raw);
    if (
      !Number.isSafeInteger(value) ||
      (name === "--ticks" && (value < 1 || value > 43200)) ||
      (name === "--seed" && value > 0xffffffff) ||
      (name === "--microsteps" && value !== 2 && value !== 4)
    )
      throw new Error(`Invalid value for ${name}`);
    values[name.slice(2) as "ticks" | "seed" | "microsteps"] = value;
  }
  return values;
}

async function main(): Promise<void> {
  const { ticks, seed, microsteps } = readOptions(process.argv.slice(2));
  await RAPIER.init();
  const game = new GameSimulation(null, 4, seed, 0, microsteps),
    durations: number[] = [];
  let peakBodies = 0,
    activeBallTicks = 0,
    peakRigidBodies = 0,
    peakColliders = 0;
  try {
    game.start();
    const start = performance.now();
    for (let tick = 0; tick < ticks; tick++) {
      for (const player of [1, 2, 3, 4] as PlayerId[]) {
        game.setAction(player, "left", (tick + player * 37) % 240 < 35);
        game.setAction(player, "right", (tick + player * 61) % 300 < 40);
      }
      const before = performance.now();
      if (!game.step()) throw new Error(`Simulation stopped at tick ${tick}`);
      durations.push(performance.now() - before);
      if (game.faultMessage || game.recoveryLog.length)
        throw new Error(
          `Simulation recovery at tick ${tick}: ${game.faultMessage ?? "unknown"}`,
        );
      const count = game.getBallBodies().length;
      peakBodies = Math.max(peakBodies, count);
      peakRigidBodies = Math.max(peakRigidBodies, game.world.bodies.len());
      peakColliders = Math.max(peakColliders, game.world.colliders.len());
      activeBallTicks += count;
    }
    const elapsedMs = performance.now() - start;
    const sorted = durations.slice().sort((a, b) => a - b);
    const percentile = (p: number) =>
      sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
    const frameDurations: number[] = [];
    for (let i = 0; i + 3 < durations.length; i += 4)
      frameDurations.push(
        durations[i] + durations[i + 1] + durations[i + 2] + durations[i + 3],
      );
    frameDurations.sort((a, b) => a - b);
    const framePercentile = (p: number) =>
      frameDurations.length
        ? frameDurations[
            Math.min(
              frameDurations.length - 1,
              Math.ceil(frameDurations.length * p) - 1,
            )
          ]
        : null;
    const physics = {
      microsteps: game.microsteps,
      timestep: game.world.timestep,
      solverIterations: game.world.integrationParameters.numSolverIterations,
      internalPgsIterations:
        game.world.integrationParameters.numInternalPgsIterations,
      maxCcdSubsteps: game.world.integrationParameters.maxCcdSubsteps,
      rapier: RAPIER.version(),
    };
    let revision = "unavailable";
    let worktreeDirty: boolean | null = null;
    try {
      revision = execFileSync("git", ["rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim();
      worktreeDirty =
        execFileSync("git", ["status", "--porcelain"], {
          encoding: "utf8",
        }).trim().length > 0;
    } catch {
      /* source archive */
    }
    console.log(
      JSON.stringify({
        kind: "headless-four-base-game-sample",
        releaseEightBallBenchmark: false,
        revision,
        worktreeDirty,
        configurationHash: createHash("sha256")
          .update(
            JSON.stringify({
              seed,
              ticks,
              baseBalls: 4,
              inputSchedule: "periodic-v1",
              physics,
            }),
          )
          .digest("hex"),
        seed,
        ticks,
        physics,
        elapsedMs,
        ticksPerSecond: (ticks * 1000) / elapsedMs,
        tickMs: {
          p50: percentile(0.5),
          p95: percentile(0.95),
          p99: percentile(0.99),
        },
        groupedFourTickSimulationMs: {
          p95: framePercentile(0.95),
          p99: framePercentile(0.99),
          groups: frameDurations.length,
        },
        peakPhysicalBalls: peakBodies,
        peakRigidBodies,
        peakColliders,
        meanPhysicalBalls: activeBallTicks / ticks,
        finalPhase: game.rules.match.phase,
        recoveryCount: game.recoveryLog.length,
        runtime: process.version,
        platform: `${platform()}-${arch()}`,
        cpu: cpus()[0]?.model ?? "unknown",
      }),
    );
  } finally {
    game.dispose();
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
