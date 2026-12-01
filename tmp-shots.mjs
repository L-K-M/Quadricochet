import { chromium } from "@playwright/test";

const base = "http://127.0.0.1:5191/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("console", (m) => {
  if (m.type() === "error") console.log("CONSOLE", m.text());
});
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
await page.goto(base);
await page.waitForTimeout(1800);
await page.screenshot({ path: "/tmp/codex-lobby.png" });
for (let i = 0; i < 4; i++) {
  const ready = page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" });
  if (await ready.isEnabled()) break;
  for (const k of ["q", "w", "e"]) await page.keyboard.press(k);
  await page.waitForTimeout(120);
}
await page
  .locator('[data-player="1"]')
  .getByRole("button", { name: "Ready" })
  .click();
await page.getByRole("button", { name: "Start practice" }).click();
await page.waitForTimeout(2500);
await page.screenshot({ path: "/tmp/codex-game.png" });
await page.keyboard.down("q");
await page.waitForTimeout(250);
await page.screenshot({ path: "/tmp/codex-flip.png" });
await page.keyboard.up("q");
await page.waitForTimeout(1200);
await page.screenshot({ path: "/tmp/codex-game2.png" });
await page.getByRole("button", { name: "Pause", exact: true }).click();
await page.waitForTimeout(500);
await page.screenshot({ path: "/tmp/codex-pause.png" });
await browser.close();
console.log("done");
