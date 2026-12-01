import { expect } from "@playwright/test";
import { test } from "./fixtures";

test("an early startup failure can return to the lobby and retry", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    let fail = true;
    window.scrollTo = (() => {
      if (fail) {
        fail = false;
        throw new Error("simulated early startup failure");
      }
    }) as typeof window.scrollTo;
  });
  await page.goto("/");
  await expect(page.locator('[data-player="1"] [data-device]')).toBeVisible();
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.getByText(/Unable to start Quadricochet/)).toContainText(
    "simulated early startup failure",
  );
  await page.getByRole("button", { name: "Return to lobby" }).click();
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await page.getByRole("button", { name: "Exit to lobby" }).click();
  expect(errors).toEqual([]);
});

test("a failed initial resize removes game listeners and returns safely to the lobby", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      if (this.classList.contains("game-frame"))
        throw new Error("simulated resize failure");
      return original.call(this);
    };
  });
  await page.goto("/");
  await expect(page.locator('[data-player="1"] [data-device]')).toBeVisible();
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.getByText(/Unable to start Quadricochet/)).toContainText(
    "simulated resize failure",
  );
  await page.getByRole("button", { name: "Return to lobby" }).click();
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
