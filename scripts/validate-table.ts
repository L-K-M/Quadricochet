import { readFileSync } from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { validateDrainData } from "../src/table/validate-drain";
import { auditInstalledTable } from "../src/table/installed-audit";
import {
  validateCanonicalAnchors,
  validateClearances,
  validateRouteTopology,
} from "../src/table/validate-table-data";

const drainPath = new URL("../src/table/generated-drain.json", import.meta.url);
validateDrainData(JSON.parse(readFileSync(drainPath, "utf8")) as unknown);
await RAPIER.init();
const game = new GameSimulation(null, 4, 144);
let errors: string[];
try {
  errors = [
    ...auditInstalledTable(game),
    ...validateCanonicalAnchors(game),
    ...validateRouteTopology(game),
    ...validateClearances(game),
  ];
} finally {
  game.dispose();
}
for (const error of errors) process.stderr.write(`${error}\n`);
if (errors.length) process.exitCode = 1;
