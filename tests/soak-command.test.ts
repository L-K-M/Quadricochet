import { expect, it } from "vitest";
import { spawnSync } from "node:child_process";

it("fails an eight-ball request before the queued extras can launch", () => {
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
    mode: "four-shooter-pressure",
    seed: 144,
    ticks: 240,
    balls: 8,
    launched: 4,
    recoveries: 0,
  });
}, 30000);

it("accepts the normal Results boundary at the exact match deadline", () => {
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "scripts/soak.ts",
      "--seed",
      "144",
      "--ticks",
      "43200",
      "--balls",
      "1",
    ],
    { encoding: "utf8", timeout: 90000 },
  );
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout.trim())).toMatchObject({
    mode: "four-shooter-pressure",
    finalTick: 43200,
    finalPhase: "results",
    recoveries: 0,
  });
}, 90000);

it("launches eight balls across all four shooters in the CI pressure sample", () => {
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "scripts/soak.ts",
      "--seed",
      "144",
      "--ticks",
      "2400",
      "--balls",
      "8",
    ],
    { encoding: "utf8", timeout: 30000 },
  );
  expect(result.status, result.stderr).toBe(0);
  const report = JSON.parse(result.stdout.trim());
  expect(report).toMatchObject({
    kind: "headless-physical-soak",
    mode: "four-shooter-pressure",
    seed: 144,
    ticks: 2400,
    balls: 8,
    peakTokens: 8,
    recoveries: 0,
  });
  expect(report.launched).toBeGreaterThanOrEqual(8);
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
