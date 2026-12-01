import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { buildFingerprints } from "./scripts/build-fingerprint.ts";
import { thirdPartyNotices } from "./scripts/third-party-notices.ts";
export default defineConfig(({ command, mode }) => {
  const fingerprints = buildFingerprints();
  const version = (
    JSON.parse(
      readFileSync(new URL("./package.json", import.meta.url), "utf8"),
    ) as { version: string }
  ).version;
  return {
    base: "./",
    define: {
      __QUAD_APP_VERSION__: JSON.stringify(version),
      __QUAD_BUILD_HASH__: JSON.stringify(
        `${command}:${mode}:${fingerprints.build}`,
      ),
      __QUAD_TABLE_HASH__: JSON.stringify(fingerprints.table),
      __QUAD_RULES_HASH__: JSON.stringify(fingerprints.rules),
      __QUAD_ASSETS_HASH__: JSON.stringify(fingerprints.assets),
    },
    plugins: [
      {
        name: "quadricochet-third-party-notices",
        apply: "build",
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "Third-Party-Notices.txt",
            source: thirdPartyNotices(),
          });
        },
      },
    ],
    server: {
      watch: { ignored: ["**/test-results/**", "**/playwright-report/**"] },
    },
  };
});
