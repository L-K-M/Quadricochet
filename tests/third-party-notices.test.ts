import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import {
  shippedAssetNotices,
  type ManifestRights,
} from "../scripts/generate-notices";

describe("third-party notices", () => {
  it("lists the rights note of runtime and fallback files", () => {
    const assets: ManifestRights[] = [
      {
        id: "audio.cue.click",
        runtimePath: "audio/click.opus",
        fallbackPath: "audio/click.wav",
        rightsNotes: "  Synthesized original.  ",
      },
      { id: "ui.favicon", runtimePath: "favicon.svg", rightsNotes: "Ours." },
    ];

    expect(
      shippedAssetNotices(
        ["favicon.svg", "audio/click.wav", "audio/click.opus"],
        assets,
      ),
    ).toEqual([
      "assets/audio/click.opus: Synthesized original.",
      "assets/audio/click.wav: Synthesized original.",
      "assets/favicon.svg: Ours.",
    ]);
  });

  it("fails for a shipped file without a rights note", () => {
    const assets: ManifestRights[] = [
      { id: "tex.a", runtimePath: "textures/a.png", rightsNotes: "Ours." },
      { id: "tex.b", runtimePath: "textures/b.png", rightsNotes: "   " },
    ];

    expect(() =>
      shippedAssetNotices(
        ["textures/a.png", "textures/b.png", "textures/stray.png"],
        assets,
      ),
    ).toThrow(
      "Shipped assets without a rights note in assets/manifests/assets.json: public/assets/textures/b.png, public/assets/textures/stray.png",
    );
  });

  it("covers every file currently shipped from public/assets", () => {
    const manifest = JSON.parse(
      readFileSync("assets/manifests/assets.json", "utf8"),
    ) as { assets: ManifestRights[] };
    const shipped = readdirSync("public/assets", {
      recursive: true,
      withFileTypes: true,
    })
      .filter((entry) => entry.isFile() && entry.name !== ".DS_Store")
      // Manifest runtime paths always use "/", whatever the platform.
      .map((entry) =>
        relative("public/assets", join(entry.parentPath, entry.name))
          .split(sep)
          .join("/"),
      );

    expect(shipped.length).toBeGreaterThan(0);
    expect(shippedAssetNotices(shipped, manifest.assets)).toHaveLength(
      shipped.length,
    );
  });
});
