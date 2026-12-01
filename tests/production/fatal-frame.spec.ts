import { expect } from "@playwright/test";
import { test } from "./fixtures";

test("a replay copy failure cannot prevent the recovery screen", async ({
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
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await page.evaluate(() => {
    const original = window.structuredClone.bind(window);
    window.structuredClone = ((value: unknown) => {
      if (
        value &&
        typeof value === "object" &&
        "header" in value &&
        "events" in value
      )
        throw new Error("simulated replay copy failure");
      return original(value);
    }) as typeof window.structuredClone;
  });
  await page.getByRole("button", { name: "Exit to lobby" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "simulated replay copy failure",
  );
  await page.getByRole("button", { name: "Return to lobby" }).click();
  await expect(page.getByText(/Latest replay recording failed:/)).toContainText(
    "The replay could not be saved",
  );
  expect(errors).toEqual([]);
});

test("an unexpected frame error stops the session visibly and returns to the lobby", async ({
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
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(performance, "now", {
      configurable: true,
      value: () => {
        throw new Error("simulated frame failure");
      },
    });
  });
  await expect(page.getByRole("alert")).toContainText(
    "simulated frame failure",
  );
  await page.evaluate(() => {
    Reflect.deleteProperty(performance, "now");
  });
  const back = page.getByRole("button", { name: "Return to lobby" });
  await expect(back).toBeFocused();
  await back.click();
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  await expect(page.getByText(/Latest replay recording failed:/)).toContainText(
    "session stopped unexpectedly",
  );
  await page.waitForTimeout(100);
  expect(errors).toEqual([]);
});

test("a lifecycle callback error is surfaced instead of leaving a half-paused game", async ({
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
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await page.evaluate(() => {
    const event = new KeyboardEvent("keydown", {
      code: "Escape",
      key: "Escape",
      bubbles: true,
    });
    Object.defineProperty(performance, "now", {
      configurable: true,
      value: () => {
        throw new Error("simulated pause failure");
      },
    });
    window.dispatchEvent(event);
    Reflect.deleteProperty(performance, "now");
  });
  await expect(page.getByRole("alert")).toContainText(
    "simulated pause failure",
  );
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.getByRole("button", { name: "Return to lobby" }).click();
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("keyboard practice remains usable when the Gamepad API throws", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "getGamepads", {
      configurable: true,
      value: () => {
        throw new Error("gamepad unavailable");
      },
    });
  });
  await page.goto("/");
  await expect(page.locator('[data-player="1"] [data-device]')).toBeVisible();
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Exit to lobby" }).click();
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  await page.waitForTimeout(100);
  expect(errors).toEqual([]);
});
