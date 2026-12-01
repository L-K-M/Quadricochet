import { expect } from "@playwright/test";
import { test } from "./fixtures";

test("production flipper recording falls back to its shipped WAV", async ({
  page,
}) => {
  const wavResponses: { status: number; type: string }[] = [];
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const state = window as unknown as { audioLengths?: number[] };
      (state.audioLengths ??= []).push(this.buffer?.length ?? 0);
      return start.apply(this, args);
    };
  });
  await page.route(/flipper-recording\.opus$/, (route) =>
    route.fulfill({ status: 200, contentType: "audio/ogg", body: "invalid" }),
  );
  page.on("response", (response) => {
    if (/flipper-recording\.wav$/.test(response.url()))
      wavResponses.push({
        status: response.status(),
        type: response.headers()["content-type"] ?? "",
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
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 15000 });
  await expect.poll(() => wavResponses.length).toBeGreaterThan(0);
  expect(wavResponses[0].status).toBe(200);
  expect(wavResponses[0].type).toMatch(/^audio\/(wav|wave|x-wav)/);
  const count = () =>
    page.evaluate(
      () =>
        (
          (window as unknown as { audioLengths?: number[] }).audioLengths ?? []
        ).filter((length) => length === 19404).length,
    );
  const before = await count();
  await page.keyboard.down("q");
  await expect.poll(count).toBeGreaterThan(before);
  await page.keyboard.up("q");
});
