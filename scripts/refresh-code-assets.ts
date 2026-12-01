/**
 * The asset manifest pins the source files that produce code-built assets
 * (`ui-code` entries such as the HUD numerals, and `parametric` hardware
 * meshes such as the kicker) by SHA-256 and byte budget. After an
 * intentional change to one of those files, run `npm run assets:refresh-code`
 * to record the new digest and, if the file grew past its budget, the new
 * size. Image and audio entries are never touched.
 *
 * The edit is textual and limited to each entry's `sha256` and `byteBudget`
 * values, so the manifest keeps its formatting and review history.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const manifestPath = resolve(root, "assets/manifests/assets.json");

interface CodeAsset {
  id: string;
  kind: string;
  sourcePaths: string[];
  byteBudget: number;
  sha256: string;
}

let text = readFileSync(manifestPath, "utf8");
const manifest = JSON.parse(text) as { assets: CodeAsset[] };
const updated: string[] = [];
for (const asset of manifest.assets) {
  if (asset.kind !== "ui-code" && asset.kind !== "parametric") continue;
  const bytes = readFileSync(resolve(root, asset.sourcePaths[0]));
  const digest = createHash("sha256").update(bytes).digest("hex");
  const budget = Math.max(asset.byteBudget, bytes.length);
  if (digest === asset.sha256 && budget === asset.byteBudget) continue;
  // Each entry starts at its unique id; edit only inside that block.
  const start = text.indexOf(`"id": "${asset.id}"`);
  const end = text.indexOf('"id": "', start + 1);
  if (start < 0) throw new Error(`Manifest entry ${asset.id} not found`);
  const block = text.slice(start, end < 0 ? undefined : end);
  const next = block
    .replace(`"sha256": "${asset.sha256}"`, `"sha256": "${digest}"`)
    .replace(`"byteBudget": ${asset.byteBudget},`, `"byteBudget": ${budget},`);
  text = text.slice(0, start) + next + (end < 0 ? "" : text.slice(end));
  updated.push(`${asset.id} (${asset.sourcePaths[0]}, ${bytes.length} bytes)`);
}
writeFileSync(manifestPath, text);
console.log(
  updated.length
    ? `Refreshed ${updated.join(", ")}.`
    : "Code-built assets already match their sources.",
);
