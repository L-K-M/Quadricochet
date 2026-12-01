import {
  closeSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { bakeDrainMesh } from "../src/table/drain-mesh";
import { validateDrainData } from "../src/table/validate-drain";

// The current drain mesh remains a greybox; this bake freezes its numeric data
// so rendering and physics share exactly the same bytes on a pinned build.
const target = fileURLToPath(
  new URL("../src/table/generated-drain.json", import.meta.url),
);
const mesh = bakeDrainMesh();
const data = {
  version: 1,
  positions: Array.from(mesh.positions),
  indices: Array.from(mesh.indices),
};
validateDrainData(data);
const output = `${JSON.stringify(data)}\n`;
const args = process.argv.slice(2);
if (
  args.length > 1 ||
  (args.length === 1 && !["--check", "--write"].includes(args[0]))
) {
  throw new Error("Use --check or --write");
}
if (!args.length || args[0] === "--check") {
  let existing = "";
  try {
    existing = readFileSync(target, "utf8");
  } catch {
    /* Missing data fails below. */
  }
  if (existing !== output) {
    process.stderr.write(
      `Baked drain mesh is missing or differs on Node ${process.version} (${process.platform}/${process.arch}); inspect the generator and run npm run table:bake -- --write.\n`,
    );
    process.exitCode = 1;
  } else
    process.stdout.write("Baked drain mesh matches the current generator.\n");
} else {
  const temporary = `${target}.${process.pid}.tmp`;
  const fd = openSync(temporary, "wx");
  try {
    try {
      writeFileSync(fd, output);
    } finally {
      closeSync(fd);
    }
    renameSync(temporary, target);
  } finally {
    try {
      unlinkSync(temporary);
    } catch {
      /* renamed or never created */
    }
  }
  process.stdout.write(
    `Baked ${mesh.positions.length / 3} vertices and ${mesh.indices.length / 3} triangles.\n`,
  );
}
