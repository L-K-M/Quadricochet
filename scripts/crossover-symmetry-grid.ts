import { spawnSync } from "node:child_process";

/** Each case is an independently reflected physical fixture, not a score simulation. */
const offsets = [
  -0.01, -0.008, -0.006, -0.004, -0.002, 0, 0.002, 0.004, 0.006, 0.008, 0.01,
];
let failures = 0;
for (const offset of offsets) {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/crossover-symmetry.ts"],
    {
      env: { ...process.env, CROSSOVER_INLET_OFFSET: String(offset) },
      encoding: "utf8",
      timeout: 10000,
      maxBuffer: 1024 * 1024,
    },
  );
  let failed = result.status !== 0;
  try {
    const data = JSON.parse(result.stdout) as {
      mouthSteps: number[];
      maxReflectedPositionErrorMeters: number;
      outletSteps: number[];
      outletTimeSpreadSeconds: number | null;
    };
    console.log(
      JSON.stringify({ offset, passed: result.status === 0, ...data }),
    );
  } catch {
    console.error(
      `Crossover case ${offset} failed to produce metrics: ${result.error?.message ?? result.stderr}`,
    );
    failed = true;
  }
  if (failed) failures++;
}
console.log(
  `Crossover symmetry: ${offsets.length - failures}/${offsets.length} cases passed.`,
);
if (failures) process.exitCode = 1;
