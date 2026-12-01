import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

interface ManifestAsset {
  id: string;
  runtimePath?: string | null;
  fallbackPath?: string | null;
  rightsNotes?: string | null;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(resolve(root, path), "utf8")) as T;
}

function publicAssets(directory: string): string[] {
  const absolute = resolve(root, "public/assets", directory);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === ".DS_Store") return [];
    const child = directory ? `${directory}/${entry.name}` : entry.name;
    return entry.isDirectory() ? publicAssets(child) : [child];
  });
}

function licenseText(packageDirectory: string): string {
  const candidates = readdirSync(packageDirectory).filter((name) =>
    /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(name),
  );
  if (!candidates.length)
    throw new Error(`No license file found in ${packageDirectory}`);
  return readFileSync(resolve(packageDirectory, candidates.sort()[0]), "utf8")
    .replace(/\r\n/g, "\n")
    .trim();
}

/**
 * Text for dist/Third-Party-Notices.txt: the full license of every runtime
 * npm dependency plus the recorded rights note of every shipped asset. A
 * dependency without a license file or a shipped asset without a manifest
 * rights note fails the build instead of producing an incomplete notice.
 */
export function thirdPartyNotices(): string {
  const manifest = readJson<{ dependencies?: Record<string, string> }>(
    "package.json",
  );
  const dependencies = Object.keys(manifest.dependencies ?? {}).sort();
  const sections = dependencies.map((name) => {
    const directory = resolve(root, "node_modules", name);
    const info = readJson<{ version: string; license?: string }>(
      `node_modules/${name}/package.json`,
    );
    return [
      `${name} ${info.version} (${info.license ?? "see license text"})`,
      "",
      licenseText(directory),
    ].join("\n");
  });

  const rights = new Map<string, string>();
  for (const asset of readJson<{ assets: ManifestAsset[] }>(
    "assets/manifests/assets.json",
  ).assets)
    for (const path of [asset.runtimePath, asset.fallbackPath])
      if (path && asset.rightsNotes?.trim())
        rights.set(path, asset.rightsNotes.trim());
  // Every file Vite copies from public/assets ships, so each one needs a note.
  const shipped = publicAssets("").map((path) => {
    const note = rights.get(path);
    if (!note)
      throw new Error(
        `Shipped asset public/assets/${path} has no rights note in assets/manifests/assets.json`,
      );
    return `assets/${path}: ${note}`;
  });

  return [
    "Quadricochet third-party notices",
    "",
    "Quadricochet's own code, rules, documents and original game data are",
    "released into the public domain under the Unlicense. The components",
    "below keep their own licenses.",
    "",
    "== Runtime dependencies ==",
    "",
    sections.join("\n\n" + "-".repeat(72) + "\n\n"),
    "",
    "== Shipped assets ==",
    "",
    ...shipped.sort(),
    "",
  ].join("\n");
}
