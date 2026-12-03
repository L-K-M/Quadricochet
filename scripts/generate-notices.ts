import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface ManifestRights {
  id: string;
  runtimePath?: string | null;
  fallbackPath?: string | null;
  rightsNotes?: string | null;
}

/**
 * Returns one `assets/<path>: <rights note>` line per shipped file, sorted.
 * `shippedPaths` are relative to public/assets, as are the manifest's runtime
 * and fallback paths. Vite copies every file under public/assets into the
 * release, so a file without a non-empty manifest rights note would ship
 * without recorded rights; that fails with every offending path listed
 * instead of producing an incomplete notice.
 */
export function shippedAssetNotices(
  shippedPaths: readonly string[],
  assets: readonly ManifestRights[],
): string[] {
  const rights = new Map<string, string>();
  for (const asset of assets) {
    const note = asset.rightsNotes?.trim();
    if (!note) continue;
    for (const path of [asset.runtimePath, asset.fallbackPath])
      if (path) rights.set(path, note);
  }

  const missing = shippedPaths.filter((path) => !rights.has(path));
  if (missing.length)
    throw new Error(
      `Shipped assets without a rights note in assets/manifests/assets.json: ${missing
        .map((path) => `public/assets/${path}`)
        .join(", ")}`,
    );

  return shippedPaths
    .map((path) => `assets/${path}: ${rights.get(path)}`)
    .sort();
}

function listFiles(base: string, directory = ""): string[] {
  const absolute = resolve(base, directory);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    // Finder metadata is never part of the release.
    if (entry.name === ".DS_Store") return [];
    const child = directory ? `${directory}/${entry.name}` : entry.name;
    return entry.isDirectory() ? listFiles(base, child) : [child];
  });
}

function writeNotices(): void {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const packageJson = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  ) as {
    name: string;
    version: string;
    dependencies: Record<string, string>;
  };

  const sections = [
    "Third-Party Notices",
    "===================",
    "",
    `${packageJson.name} ${packageJson.version}`,
    "",
    "Quadricochet's own code, rules, documents and original game data are released",
    "into the public domain under the Unlicense.",
    "",
    readFileSync(join(root, "LICENSE"), "utf8").trim(),
  ];

  for (const [name, version] of Object.entries(packageJson.dependencies).sort(
    ([a], [b]) => a.localeCompare(b),
  )) {
    const packageRoot = join(root, "node_modules", name);
    const metadata = JSON.parse(
      readFileSync(join(packageRoot, "package.json"), "utf8"),
    ) as { license?: string };
    const licensePath = ["LICENSE", "LICENSE.md", "COPYING"]
      .map((candidate) => join(packageRoot, candidate))
      .find((candidate) => {
        try {
          readFileSync(candidate);
          return true;
        } catch {
          return false;
        }
      });
    if (!licensePath)
      throw new Error(`Missing license text for runtime dependency ${name}`);
    sections.push(
      "",
      "-".repeat(72),
      `${name} ${version}`,
      `License: ${metadata.license ?? "see license text"}`,
      "",
      readFileSync(licensePath, "utf8").trim(),
    );
  }

  const manifest = JSON.parse(
    readFileSync(join(root, "assets/manifests/assets.json"), "utf8"),
  ) as { assets: ManifestRights[] };
  sections.push(
    "",
    "-".repeat(72),
    "Shipped assets",
    "",
    ...shippedAssetNotices(
      listFiles(join(root, "public/assets")),
      manifest.assets,
    ),
  );

  const output = join(root, "dist", "Third-Party-Notices.txt");
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${sections.join("\n")}\n`, "utf8");
  console.log(`Wrote ${output}`);
}

const isCli =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) writeNotices();
