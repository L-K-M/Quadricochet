import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { ReplayV2 } from "../../src/input/replay-v2";
import { test } from "./fixtures";

test("a flipper held from the lobby is recorded on the first game tick", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator('[data-player="1"] [data-device]')).toBeVisible();
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.keyboard.down("q");
  await page.getByRole("button", { name: "Start practice" }).click();
  const overlay = page.locator("[data-overlay]");
  await expect(overlay).toHaveText(/^[123]$/);
  await expect(overlay).toBeEmpty({ timeout: 30000 });
  await page.waitForTimeout(200);
  await expect(overlay).toBeEmpty();
  await page.keyboard.up("q");
  await page.waitForTimeout(150);
  await expect(overlay).toBeEmpty();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Exit to lobby" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("button", { name: "Download last diagnostic replay" })
      .click(),
  ]);
  const path = await download.path();
  expect(path).not.toBeNull();
  const replay = JSON.parse(readFileSync(path!, "utf8")) as ReplayV2;
  const edges = replay.events.filter(
    (event) =>
      event.type === "command" && event.player === 1 && event.action === "left",
  );
  expect(edges[0]).toMatchObject({ tick: 0, pressed: true });
  expect(edges).toContainEqual(expect.objectContaining({ pressed: false }));
});
