import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { ReplayV2 } from "../../src/input/replay-v2";
import { test } from "./fixtures";

test("practice exit during the opening countdown exports a verifiable zero-tick replay", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator('[data-player="1"] [data-device]')).toBeVisible();
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const overlay = document.querySelector<HTMLElement>("[data-overlay]");
      const exit = document.querySelector<HTMLButtonElement>("[data-exit]");
      if (overlay && exit && /^[123]$/.test(overlay.textContent ?? "")) {
        observer.disconnect();
        exit.click();
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("button", { name: "Download last diagnostic replay" })
      .click(),
  ]);
  const path = await download.path();
  expect(path).not.toBeNull();
  const replay = JSON.parse(readFileSync(path!, "utf8")) as ReplayV2;
  expect(replay.header.finalTick).toBe(0);
  expect(replay.events).toEqual([
    { type: "end", tick: 0, outcome: "practice-exit" },
  ]);
  await page.getByRole("button", { name: "Verify diagnostic replay" }).click();
  await page.locator('input[type="file"]').setInputFiles(path!);
  await page
    .getByRole("button", { name: "Verify replay", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Diagnostic hashes match",
    { timeout: 30000 },
  );
  expect(errors).toEqual([]);
});
