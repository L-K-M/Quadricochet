import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../../src/simulation/game";
import { diagnosticReplayTarget } from "../../src/simulation/diagnostic-replay";
import { ReplayV2Driver } from "../../src/input/replay-v2-driver";
import type { ReplayV2 } from "../../src/input/replay-v2";
import { test } from "./fixtures";

test("production practice exports its real diagnostic recording and replays it", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await expect(page.locator("[data-overlay]")).toHaveText(/^[123]$/);
  await expect(page.locator("[data-overlay]")).toHaveText("", {
    timeout: 30000,
  });
  await page.keyboard.press("q");
  await page.waitForTimeout(250);
  await expect(page.locator("[data-overlay]")).toBeEmpty();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Exit to lobby" }).click();
  const downloadButton = page.getByRole("button", {
    name: "Download last diagnostic replay",
  });
  await expect(downloadButton).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    downloadButton.click(),
  ]);
  const path = await download.path();
  expect(path).not.toBeNull();
  const replay = JSON.parse(readFileSync(path!, "utf8")) as ReplayV2;
  expect(replay.header.purpose).toBe("diagnostic");
  expect(replay.header.mode).toBe("practice");
  expect(replay.header.practiceSeat).toBe(1);
  expect(replay.header.finalTick).toBeGreaterThan(0);
  expect(replay.events.some((event) => event.type === "start")).toBe(true);
  expect(replay.events).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: "command",
        player: 1,
        action: "left",
        pressed: true,
      }),
      expect.objectContaining({
        type: "command",
        player: 1,
        action: "left",
        pressed: false,
      }),
    ]),
  );
  expect(replay.events.some((event) => event.type === "pause")).toBe(true);
  expect(replay.events.at(-1)).toMatchObject({
    type: "end",
    outcome: "practice-exit",
  });
  await page
    .locator('[data-player="1"] [data-device]')
    .selectOption("keyboard:2");
  await expect(downloadButton).toBeVisible();
  await page.getByRole("button", { name: "Verify diagnostic replay" }).click();
  await page.locator('input[type="file"]').setInputFiles(path!);
  for (const rate of ["30", "60", "120"]) {
    await page.getByLabel("Simulated render schedule").selectOption(rate);
    await page
      .getByRole("button", { name: "Verify replay", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText(`at ${rate} Hz`, {
      timeout: 30000,
    });
    await expect(page.getByRole("status")).toContainText(
      "Diagnostic hashes match",
    );
  }
  await page.locator('input[type="file"]').setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await page
    .getByRole("button", { name: "Verify replay", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Replay verification failed",
  );
  await page.getByRole("button", { name: "Return to lobby" }).click();
  await expect(
    page.getByRole("button", { name: "Verify diagnostic replay" }),
  ).toBeFocused();
  await RAPIER.init();
  const game = new GameSimulation(
    replay.header.practiceSeat,
    replay.header.baseCount,
    replay.header.seed,
    replay.header.rotation,
    replay.header.microsteps,
  );
  try {
    const driver = new ReplayV2Driver(
      JSON.stringify(replay),
      replay.header,
      diagnosticReplayTarget(game),
    );
    while (!driver.done) expect(driver.advance()).toBe(true);
    expect(game.rules.match.tick).toBe(replay.header.finalTick);
  } finally {
    game.dispose();
  }
  expect(errors).toEqual([]);
});
