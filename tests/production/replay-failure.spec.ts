import { expect } from "@playwright/test";
import { test } from "./fixtures";

async function readyPractice(page: import("@playwright/test").Page) {
  await expect(page.locator('[data-player="1"] [data-device]')).toBeVisible();
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-overlay]")).toHaveText(/^[123]$/);
}

test("a failed new recording explains that the older download is from an earlier session", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await readyPractice(page);
  await page.getByRole("button", { name: "Exit to lobby" }).click();
  await expect(
    page.getByRole("button", { name: "Download last diagnostic replay" }),
  ).toBeVisible();
  await readyPractice(page);
  await expect(page.locator("[data-overlay]")).toHaveText("", {
    timeout: 30000,
  });
  await page.evaluate(() => {
    for (let i = 0; i < 75; i++) {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { code: "KeyQ", key: "q", bubbles: true }),
      );
      window.dispatchEvent(
        new KeyboardEvent("keyup", { code: "KeyQ", key: "q", bubbles: true }),
      );
    }
  });
  await expect(page.locator(".game-note")).toContainText(
    "Replay recording stopped:",
    { timeout: 10000 },
  );
  await page.getByRole("button", { name: "Exit to lobby" }).click();
  await expect(page.getByText(/Latest replay recording failed:/)).toContainText(
    "The download is from an earlier session.",
  );
  await expect(
    page.getByRole("button", { name: "Download last diagnostic replay" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
