import { chromium } from "@playwright/test";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("console", (m) => console.log("CONSOLE", m.type(), m.text()));
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
await page.goto("http://127.0.0.1:5191/");
await page.waitForTimeout(1500);
console.log("title:", await page.title());
console.log(
  "app html head:",
  (await page.locator("#app").innerHTML()).slice(0, 300),
);
for (let i = 0; i < 4; i++) {
  const ready = page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" });
  console.log(
    "ready count",
    await ready.count(),
    "enabled",
    await ready.isEnabled().catch(() => false),
  );
  if (await ready.isEnabled()) break;
  for (const k of ["q", "w", "e"]) await page.keyboard.press(k);
  await page.waitForTimeout(150);
}
await page
  .locator('[data-player="1"]')
  .getByRole("button", { name: "Ready" })
  .click();
await page.waitForTimeout(300);
console.log(
  "after ready, start count:",
  await page.getByRole("button", { name: "Start practice" }).count(),
);
await page.getByRole("button", { name: "Start practice" }).click();
await page.waitForTimeout(2000);
console.log("canvas count:", await page.locator("canvas").count());
console.log(
  "overlay text:",
  JSON.stringify(
    (
      await page
        .locator("[data-overlay]")
        .textContent()
        .catch(() => "none")
    )?.slice(0, 200),
  ),
);
console.log("pause count:", await page.locator("[data-pause]").count());
console.log(
  "app html:",
  (await page.locator("#app").innerHTML()).slice(0, 600),
);
await browser.close();
