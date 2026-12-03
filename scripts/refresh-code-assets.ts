/**
 * The asset manifest pins the source files behind code-built assets
 * (`ui-code` entries such as the HUD numerals, and `parametric` hardware
 * meshes such as the kicker) by SHA-256 and byte budget. After an
 * intentional change to one of those files, run `npm run assets:refresh-code`
 * to record each first source path's digest and exact size. Image and audio
 * entries are never touched.
 *
 * Budget changes are printed prominently because a budget is a review limit:
 * a reviewer must see when a source grew (or shrank) rather than have the
 * limit silently follow the file.
 *
 * The manifest is parsed, edited and re-serialized through Prettier with the
 * repository configuration, which reproduces the committed formatting.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";

const CODE_BUILT_KINDS = new Set(["ui-code", "parametric"]);

const root = fileURLToPath(new URL("..", import.meta.url));
const manifestPath = resolve(root, "assets/manifests/assets.json");

interface ManifestEntry {
  id: string;
  kind: string;
  sourcePaths: string[];
  byteBudget: number;
  sha256: string;
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  assets: ManifestEntry[];
};

const digestChanges: string[] = [];
const budgetChanges: string[] = [];
for (const asset of manifest.assets) {
  if (!CODE_BUILT_KINDS.has(asset.kind)) continue;

  const sourcePath = asset.sourcePaths[0];
  if (!sourcePath)
    throw new Error(`Manifest entry ${asset.id} has no source path`);

  const bytes = readFileSync(resolve(root, sourcePath));
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== asset.sha256) {
    digestChanges.push(`${asset.id} (${sourcePath})`);
    asset.sha256 = digest;
  }

  if (bytes.length !== asset.byteBudget) {
    budgetChanges.push(
      `${asset.id} (${sourcePath}): ${asset.byteBudget} -> ${bytes.length} bytes`,
    );
    asset.byteBudget = bytes.length;
  }
}

if (!digestChanges.length && !budgetChanges.length) {
  console.log("Code-built assets already match their sources.");
  process.exit(0);
}

const formatted = await format(JSON.stringify(manifest, null, 2), {
  ...(await resolveConfig(manifestPath)),
  filepath: manifestPath,
});
writeFileSync(manifestPath, formatted);

if (digestChanges.length)
  console.log(`Refreshed sha256 for ${digestChanges.join(", ")}.`);
if (budgetChanges.length) {
  console.warn("BYTE BUDGET CHANGED. Review each change before committing:");
  for (const change of budgetChanges) console.warn(`  ${change}`);
}
