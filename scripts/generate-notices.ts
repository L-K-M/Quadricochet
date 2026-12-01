import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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

const output = join(root, "dist", "Third-Party-Notices.txt");
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${sections.join("\n")}\n`, "utf8");
console.log(`Wrote ${output}`);
