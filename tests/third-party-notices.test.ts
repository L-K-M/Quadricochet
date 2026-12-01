import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { thirdPartyNotices } from "../scripts/third-party-notices";

describe("third-party notices", () => {
  const notices = thirdPartyNotices();

  it("carries the full license of each runtime dependency", () => {
    expect(notices).toMatch(/^three \S+ \(MIT\)$/m);
    expect(notices).toContain("The MIT License");
    expect(notices).toMatch(
      /^@dimforge\/rapier3d-compat \S+ \(Apache-2\.0\)$/m,
    );
    expect(notices).toContain("Apache License");
  });

  it("lists a rights note for every shipped public asset", () => {
    for (const directory of ["audio", "textures"])
      for (const name of readdirSync(`public/assets/${directory}`))
        expect(notices).toMatch(
          new RegExp(
            `^assets/${directory}/${name.replace(".", "\\.")}: \\S`,
            "m",
          ),
        );
  });
});
