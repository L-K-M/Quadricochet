import { test as base } from "@playwright/test";

// Production smoke tests validate behavior and artifacts, not host rendering
// throughput. Fifty milliseconds equals the simulator's twelve-tick frame cap.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript((frameMs) => {
      const schedule = window.requestAnimationFrame.bind(window);
      let now: number | null = null;
      window.requestAnimationFrame = (callback) =>
        schedule((time) => {
          now = (now ?? time) + frameMs;
          callback(now);
        });
    }, 50);
    await use(page);
  },
});
