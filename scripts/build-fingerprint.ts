import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
function files(path: string): string[] {
  const absolute = resolve(root, path);
  return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === ".DS_Store") return [];
    const child = `${path}/${entry.name}`;
    if (entry.isDirectory()) return files(child);
    if (entry.isFile()) return [child];
    throw new Error(`Unsupported fingerprint input: ${child}`);
  });
}
function digest(paths: readonly string[]): string {
  const hash = createHash("sha256");
  for (const path of [...paths].sort()) {
    const canonical = relative(root, resolve(root, path)).split(sep).join("/");
    const name = Buffer.from(canonical, "utf8"),
      content = readFileSync(resolve(root, path));
    hash
      .update(`${name.length}:`)
      .update(name)
      .update(`${content.length}:`)
      .update(content);
  }
  return hash.digest("hex");
}
/** Conservative identities; a source or dependency-lock change invalidates playback. */
export function buildFingerprints() {
  const source = files("src"),
    assets = [...files("assets"), ...files("public")];
  return {
    build: digest([
      ...source,
      ...assets,
      "package.json",
      "package-lock.json",
      "tsconfig.json",
      ".nvmrc",
      ".npmrc",
      "vite.config.ts",
      "scripts/build-fingerprint.ts",
      "scripts/third-party-notices.ts",
      "index.html",
    ]),
    table: digest(
      source
        .filter(
          (path) =>
            path.startsWith("src/table/") ||
            path.startsWith("src/physics/") ||
            path.startsWith("src/simulation/") ||
            path.startsWith("src/mechanisms/"),
        )
        .concat("package-lock.json"),
    ),
    rules: digest(
      source
        .filter(
          (path) =>
            path.startsWith("src/core/") ||
            path.startsWith("src/mechanisms/") ||
            path.startsWith("src/physics/") ||
            path.startsWith("src/simulation/"),
        )
        .concat("package-lock.json"),
    ),
    assets: digest(assets),
  };
}
