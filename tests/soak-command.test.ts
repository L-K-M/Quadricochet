import { expect, it } from "vitest";
import { spawnSync } from "node:child_process";

it("fails the eight-ball soak gate when the game cannot produce eight live balls", () => {
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "scripts/soak.ts",
      "--seed",
      "144",
      "--ticks",
      "240",
      "--balls",
      "8",
    ],
    { encoding: "utf8", timeout: 30000 },
  );
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("requested 8");
  expect(JSON.parse(result.stdout.trim())).toMatchObject({
    kind: "headless-physical-soak",
    seed: 144,
    ticks: 240,
    balls: 8,
    peakLive: 1,
    recoveries: 0,
  });
}, 30000);

it("accepts a one-ball smoke sample and rejects malformed options", () => {
  const run = (...args: string[]) =>
    spawnSync(
      process.execPath,
      ["--import", "tsx", "scripts/soak.ts", ...args],
      { encoding: "utf8", timeout: 30000 },
    );
  expect(run("--ticks", "240", "--balls", "1").status).toBe(0);
  const bad = run("--ticks", "240", "--ticks", "1");
  expect(bad.status).not.toBe(0);
  expect(bad.stderr).toContain("Invalid soak option");
}, 30000);
