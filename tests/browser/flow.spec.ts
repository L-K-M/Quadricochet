import { test, expect, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defaultPreferences } from "../../src/settings/preferences";
import { MIN_COMPRESSION } from "../../src/core/shooter";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("quadricochet:fixture", "integration");
  });
});

for (const outcome of ["ok", "missing", "corrupt"] as const) {
  test(`playfield artwork ${outcome} leaves a usable game surface`, async ({
    page,
  }) => {
    const artUrl = /\/assets\/textures\/cream-phenolic-v\d+\.png$/;
    if (outcome !== "ok")
      await page.route(artUrl, (route) =>
        outcome === "missing"
          ? route.abort()
          : route.fulfill({
              status: 200,
              contentType: "image/png",
              body: "invalid image",
            }),
      );
    await page.goto("/");
    const ready = page
      .locator('[data-player="1"]')
      .getByRole("button", { name: "Ready" });
    await expect(ready).toBeVisible();
    for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
      for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
    await expect(ready).toBeEnabled();
    await ready.click();
    const loaded =
      outcome !== "ok"
        ? null
        : page.waitForResponse((response) => artUrl.test(response.url()));
    await page.getByRole("button", { name: "Start practice" }).click();
    const canvas = page.locator("canvas");
    await expect(canvas).toBeVisible();
    const status = page.locator("[data-art-status]");
    if (outcome !== "ok") {
      await expect(status).toHaveText(/linework is painted on a flat fill/);
      await expect(canvas).toHaveAttribute("data-playfield-art", "fallback");
    } else {
      expect((await loaded!)!.status()).toBe(200);
      await expect(status).toBeHidden();
      await expect(canvas).toHaveAttribute("data-playfield-art", "ready");
    }
    await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
    await page.keyboard.press("q");
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            window
              .__quadricochetFixture!.appliedCommands()
              .some(
                (command) =>
                  command.player === 1 &&
                  command.action === "left" &&
                  command.pressed,
              ),
          ),
        { timeout: 10000 },
      )
      .toBe(true);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  });
}

test("target, spinner and fixed rail renders follow their physical bodies", async ({
  page,
}) => {
  await page.goto("/");
  const ready = page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" });
  await expect(ready).toBeVisible();
  for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
    for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await ready.click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
  const alignment = await page.evaluate(() => {
    window.__quadricochetFixture!.advance(0);
    return window.__quadricochetFixture!.mechanismAlignment();
  });
  expect(alignment.targetErrors).toHaveLength(12);
  expect(alignment.spinnerErrors).toHaveLength(4);
  for (const error of [...alignment.targetErrors, ...alignment.spinnerErrors])
    expect(error).toBeLessThan(0.00001);
  expect(alignment.railErrors.length).toBeGreaterThan(20);
  for (const error of alignment.railErrors) expect(error).toBeLessThan(0.001);
});

test("a stalled frame explains the performance pause and freezes the clock", async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await page.addInitScript((preferences) => {
    window.localStorage.setItem(
      "quadricochet.preferences.v1",
      JSON.stringify({ ...preferences, quality: "low" }),
    );
  }, defaultPreferences());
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
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
  await expect
    .poll(
      () =>
        page.evaluate(
          () => window.__quadricochetFixture!.appliedCommands().length,
        ),
      { timeout: 15000 },
    )
    .toBeGreaterThan(0);
  await page.evaluate(() => window.__quadricochetFixture!.useRealClock());
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await page.evaluate(() => {
    const until = performance.now() + 350;
    while (performance.now() < until) {
      // Block one frame deliberately; the game must pause rather than skip ticks.
    }
  });
  await expect(page.locator("[data-pause-reason]")).toContainText(
    "could not keep up",
  );
  const tick = await page.evaluate(
    () => window.__quadricochetFixture!.advance(0).tick,
  );
  await page.waitForTimeout(200);
  expect(
    await page.evaluate(() => window.__quadricochetFixture!.advance(0).tick),
  ).toBe(tick);
  const commandsBeforeResume = await page.evaluate(
    () => window.__quadricochetFixture!.appliedCommands().length,
  );
  await page.getByRole("button", { name: "Ready player 1" }).click();
  await expect
    .poll(
      () =>
        page.evaluate(
          () => window.__quadricochetFixture!.appliedCommands().length,
        ),
      { timeout: 10000 },
    )
    .toBeGreaterThan(commandsBeforeResume);
  // The real clock stays on, so a slow runner can stall again before the
  // click lands; the Pause button does nothing while already paused. Ready
  // the seat again in that case and retry the manual pause.
  const reason = page.locator("[data-pause-reason]");
  await expect(async () => {
    if ((await reason.count()) > 0) {
      if (/press launch or select Ready/.test((await reason.textContent())!))
        return;
      await page.getByRole("button", { name: "Ready player 1" }).click();
      await expect(reason).toHaveCount(0, { timeout: 5000 });
    }
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(reason).toContainText("press launch or select Ready", {
      timeout: 1000,
    });
  }).toPass({ timeout: 30000 });
});

test("the integration fixture keeps advancing through a slow rendered frame", async ({
  page,
}) => {
  await page.goto("/");
  const ready = page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" });
  for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
    for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await expect(ready).toBeEnabled();
  await ready.click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__quadricochetFixture!.appliedCommands().length,
      ),
    )
    .toBeGreaterThan(0);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  const before = await page.evaluate(
    () => window.__quadricochetFixture!.state().tick,
  );
  await page.evaluate(() => {
    const until = performance.now() + 350;
    while (performance.now() < until) {
      // Software WebGL may exceed the production wall-clock budget in CI.
    }
  });
  await expect
    .poll(() => page.evaluate(() => window.__quadricochetFixture!.state().tick))
    .toBeGreaterThan(before);
  await expect(page.locator("[data-pause-reason]")).toBeHidden();
});

test("ball ownership markers follow the rendered camera projection", async ({
  page,
}) => {
  await page.goto("/");
  const ready = page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" });
  await expect(ready).toBeVisible();
  for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
    for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await ready.click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const positions = window.__quadricochetFixture!.markerProjection();
        return positions.length
          ? Math.max(
              ...positions.map((p) =>
                Math.max(
                  Math.abs(p.expectedX - p.actualX),
                  Math.abs(p.expectedY - p.actualY),
                ),
              ),
            )
          : Infinity;
      }),
    )
    .toBeLessThan(0.001);
});

test("a 240-pixel-tall landscape screen fits the cabinet without scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 240 });
  await page.goto("/");
  await page.getByRole("button", { name: "Quick practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  const layout = await page.evaluate(() => ({
    height: document.documentElement.scrollHeight,
    frame: document.querySelector("[data-frame]")!.getBoundingClientRect()
      .width,
  }));
  expect(layout.height).toBeLessThanOrEqual(240);
  expect(layout.frame).toBeGreaterThanOrEqual(320);
  // Too short to show the seat label, but a screen reader still reads it.
  await expect(
    page.locator('.score-plate[data-seat-color="1"]'),
  ).toMatchAriaSnapshot("- text: /Player 1/");
});

test("score plates, clock and rail buttons do not overlap on short screens", async ({
  page,
}) => {
  const overlaps = () =>
    page.evaluate(() => {
      const items = [
        ...document.querySelectorAll(
          ".rail > .score-plate, .rail > .hud-clock, .game-actions > .cab-button",
        ),
      ]
        .filter((e) => !(e as HTMLElement).hidden)
        .map((e) => ({
          name: (e.textContent ?? "").trim(),
          r: e.getBoundingClientRect(),
        }));
      const found: string[] = [];
      for (const [i, a] of items.entries())
        for (const b of items.slice(i + 1)) {
          const x =
            Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
          const y =
            Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
          if (x > 0.5 && y > 0.5) found.push(`${a.name} / ${b.name}`);
        }
      return found;
    });
  await page.setViewportSize({ width: 844, height: 240 });
  await page.goto("/");
  await page.getByRole("button", { name: "Quick practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  expect(await overlaps()).toEqual([]);
  await page.getByRole("button", { name: "Exit to lobby" }).click();
  const ready = page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" });
  await expect(ready).toBeVisible();
  for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
    for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await ready.click();
  await page
    .getByRole("button", { name: "Computer takes unready seats" })
    .click();
  await page.getByRole("button", { name: "Start four-player match" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  // Four plates share the rails with the clock and four buttons.
  for (const [width, height] of [
    [844, 240],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height });
    await expect.poll(overlaps).toEqual([]);
  }
  // Short labels keep their full accessible names.
  await expect(
    page.getByRole("button", { name: "Abandon match" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Enter fullscreen" }),
  ).toBeVisible();
});

test("touch buttons sit beside the table under full-width rails on short screens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 240 });
  await page.goto("/");
  const seat = page.locator('[data-player="1"]');
  await seat.locator("[data-device]").selectOption("touch");
  await seat.getByRole("button", { name: "Ready", exact: true }).click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
  await expect(page.locator(".game-shell")).toHaveClass(/has-touch/);
  const layout = await page.evaluate(() => {
    const box = (e: Element) => e.getBoundingClientRect();
    const frame = box(document.querySelector("[data-frame]")!);
    const shell = document.querySelector(".game-shell")!;
    const content = box(shell);
    const style = getComputedStyle(shell);
    const inner = {
      left: content.left + parseFloat(style.paddingLeft),
      right: content.right - parseFloat(style.paddingRight),
    };
    const rails = [...shell.querySelectorAll(":scope > .rail")].map(box);
    const pads = [...shell.querySelectorAll(":scope > .touch-pad")].map(box);
    const meet = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    return {
      railsSpan: rails.every(
        (r) => r.left <= inner.left + 1 && r.right >= inner.right - 1,
      ),
      padsClear: pads.every(
        (p) => !meet(p, frame) && rails.every((r) => !meet(p, r)),
      ),
      pads: pads.length,
      scrolls: document.documentElement.scrollHeight > innerHeight,
    };
  });
  expect(layout).toEqual({
    railsSpan: true,
    padsClear: true,
    pads: 2,
    scrolls: false,
  });
});

for (const viewport of ["narrow", "short"] as const) {
  test(`ownership badges remain inside a ${viewport} game frame`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page
      .getByRole("combobox", { name: "Corner", exact: true })
      .selectOption("2");
    const ready = page
      .locator('[data-player="2"]')
      .getByRole("button", { name: "Ready" });
    await expect(ready).toBeVisible();
    for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
      for (const key of ["u", "i", "o"]) await page.keyboard.press(key);
    await ready.click();
    await page.getByRole("button", { name: "Start practice" }).click();
    await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
    if (viewport === "short") {
      await page.setViewportSize({ width: 1280, height: 210 });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      const frameWidth = await page
        .locator("[data-frame]")
        .evaluate((frame) => frame.getBoundingClientRect().width);
      expect(frameWidth).toBeGreaterThanOrEqual(320);
    }
    // After its first drain, seat 2's ball is fed back and waits in the
    // shooter lane at about 93.8% of the frame width.
    const result = await page.evaluate(() => {
      const frame = document.querySelector<HTMLElement>("[data-frame]")!;
      let foundEdge = false;
      let clipped = false;
      for (let i = 0; i < 400; i++) {
        window.__quadricochetFixture!.advance(8);
        const marker = frame.querySelector<HTMLElement>(
          ".ball-marker:not([hidden])",
        );
        if (!marker || Number.parseFloat(marker.style.left) < 93.5) continue;
        foundEdge = true;
        const box = marker.getBoundingClientRect(),
          bounds = frame.getBoundingClientRect();
        if (
          box.left < bounds.left - 0.5 ||
          box.right > bounds.right + 0.5 ||
          box.top < bounds.top - 0.5 ||
          box.bottom > bounds.bottom + 0.5
        )
          clipped = true;
      }
      return { foundEdge, clipped };
    });
    expect(result).toEqual({ foundEdge: true, clipped: false });
    if (viewport === "short") {
      // The page keeps stepping the game on every animation frame, so wait
      // until the ball has just been fed back: it then rests in the shooter
      // lane for about 90 frames, long enough for the checks below. Where
      // the loop above stops in the ball's cycle depends on the table.
      const fed = await page.evaluate(() => {
        const frame = document.querySelector<HTMLElement>("[data-frame]")!;
        const visible = () =>
          frame.querySelector(".ball-marker:not([hidden])") !== null;
        let wasHidden = false;
        for (let i = 0; i < 400; i++) {
          window.__quadricochetFixture!.advance(8);
          if (!visible()) wasHidden = true;
          else if (wasHidden) return true;
        }
        return false;
      });
      expect(fed).toBe(true);
      const marker = page.locator(".ball-marker:visible").first();
      await marker.evaluate((element) => {
        (element as HTMLElement).style.fontSize = "20px";
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await page.evaluate(() => window.__quadricochetFixture!.advance(0));
      const boxes = await marker.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const frame = element.closest("[data-frame]")!.getBoundingClientRect();
        return {
          height: box.height,
          clipped:
            box.left < frame.left - 0.5 ||
            box.right > frame.right + 0.5 ||
            box.top < frame.top - 0.5 ||
            box.bottom > frame.bottom + 0.5,
        };
      });
      expect(boxes.height).toBeGreaterThan(20);
      expect(boxes.clipped).toBe(false);
      await marker.evaluate((element) => {
        (element as HTMLElement).style.paddingBottom = "7px";
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await page.evaluate(() => window.__quadricochetFixture!.advance(0));
      const padded = await marker.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const frame = element.closest("[data-frame]")!.getBoundingClientRect();
        return { height: box.height, bottom: box.bottom - frame.bottom };
      });
      expect(padded.height).toBeGreaterThan(boxes.height);
      expect(padded.bottom).toBeLessThanOrEqual(0.5);
    }
  });
}

test("a stationary ball's badge stays inside the frame after a resize", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Corner", exact: true })
    .selectOption("2");
  await page.getByRole("button", { name: "Quick practice" }).click();
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
  // Freeze the ball near the right edge, where the wide frame leaves room
  // for the badge beside it but a narrow frame does not. After its first
  // drain the ball waits in the shooter lane at about 93.8% of the width.
  const foundEdge = await page.evaluate(() => {
    const frame = document.querySelector<HTMLElement>("[data-frame]")!;
    for (let i = 0; i < 400; i++) {
      window.__quadricochetFixture!.advance(8);
      const marker = frame.querySelector<HTMLElement>(
        ".ball-marker:not([hidden])",
      );
      if (!marker || Number.parseFloat(marker.style.left) < 93.5) continue;
      document.querySelector<HTMLButtonElement>("[data-pause]")!.click();
      return true;
    }
    return false;
  });
  expect(foundEdge).toBe(true);
  const marker = page.locator(".ball-marker:not([hidden])").first();
  const left = await marker.evaluate((element) => element.style.left);
  const clipped = () =>
    marker.evaluate((element) => {
      const box = element.getBoundingClientRect(),
        bounds = element.closest("[data-frame]")!.getBoundingClientRect();
      return box.left < bounds.left - 0.5 || box.right > bounds.right + 0.5;
    });
  expect(await clipped()).toBe(false);
  await page.setViewportSize({ width: 390, height: 844 });
  for (let frame = 0; frame < 3; frame++)
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  expect(await clipped()).toBe(false);
  expect(await marker.evaluate((element) => element.style.left)).toBe(left);
});

test("a delayed art load cannot affect a later practice session", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let release!: () => void;
  let requested!: () => void;
  let finished!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const firstRequest = new Promise<void>((resolve) => {
    requested = resolve;
  });
  const firstFinished = new Promise<void>((resolve) => {
    finished = resolve;
  });
  await page.addInitScript(() => {
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLImageElement.prototype,
      "src",
    )!;
    let imageNumber = 0;
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      ...descriptor,
      set(value: string) {
        descriptor.set!.call(
          this,
          /cream-phenolic-v\d+\.png$/.test(value)
            ? `${value}?art-session=${++imageNumber}`
            : value,
        );
      },
    });
  });
  let first = true;
  await page.route(
    /\/assets\/textures\/cream-phenolic-v\d+\.png\?art-session=\d+$/,
    async (route) => {
      if (first) {
        first = false;
        requested();
        await held;
        await route
          .fulfill({
            status: 200,
            contentType: "image/png",
            body: "invalid old image",
          })
          .catch(() => {});
        finished();
        return;
      }
      await route.continue().catch(() => {});
    },
  );
  try {
    await page.goto("/");
    const ready = page
      .locator('[data-player="1"]')
      .getByRole("button", { name: "Ready" });
    await expect(ready).toBeVisible();
    for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
      for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
    await ready.click();
    await page.getByRole("button", { name: "Start practice" }).click();
    await firstRequest;
    await page.getByRole("button", { name: "Exit to lobby" }).click();
    await expect(ready).toBeVisible();
    for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
      for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
    await ready.click();
    await page.getByRole("button", { name: "Start practice" }).click();
    await expect(page.locator("canvas")).toHaveAttribute(
      "data-playfield-art",
      "ready",
    );
    release();
    await firstFinished;
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect(page.locator("canvas")).toHaveAttribute(
      "data-playfield-art",
      "ready",
    );
    await expect(page.locator("[data-art-status]")).toBeHidden();
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(page.getByText("Paused", { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    release();
  }
});

test("artwork that arrives during play does not compile new shaders", async ({
  page,
}) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    /\/assets\/textures\/cream-phenolic-v\d+\.png$/,
    async (route) => {
      await held;
      await route.continue().catch(() => {});
    },
  );
  try {
    await page.goto("/");
    const ready = page
      .locator('[data-player="1"]')
      .getByRole("button", { name: "Ready" });
    await expect(ready).toBeVisible();
    for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
      for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
    await ready.click();
    await page.getByRole("button", { name: "Start practice" }).click();
    const canvas = page.locator("[data-frame] canvas");
    // The countdown may wait for artwork, but not forever.
    await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 15000 });
    await expect(canvas).toHaveAttribute("data-playfield-art", "loading");
    const programs = () =>
      page.evaluate(() => window.__quadricochetFixture!.renderStats().programs);
    const before = await programs();
    expect(before).toBeGreaterThan(0);
    release();
    await expect(canvas).toHaveAttribute("data-playfield-art", "ready");
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    expect(await programs()).toBe(before);
  } finally {
    release();
  }
});

// Start the accelerated match on the same animation frame as the end of the
// real countdown. A fixed sleep can leave the game running in software WebGL
// long enough to trigger the intentional performance pause before the fixture.
async function advanceFullMatch(page: Page, heldCode?: string) {
  return advanceAfterCountdown(page, 43200, heldCode);
}

async function advanceAfterCountdown(
  page: Page,
  ticks: number,
  heldCode?: string,
) {
  return page.evaluate(
    ({ ticks, heldCode }) =>
      new Promise<{ tick: number; phase: string }>((resolve, reject) => {
        let finished = false;
        const timeout = setTimeout(() => {
          finished = true;
          reject(new Error("The match countdown did not finish in time"));
        }, 10000);
        const wait = () => {
          if (finished) return;
          const overlay = document.querySelector("[data-overlay]");
          const text = overlay?.textContent?.trim() ?? "";
          if (text.includes("Paused")) {
            finished = true;
            clearTimeout(timeout);
            reject(new Error(`The match paused before the fixture: ${text}`));
          } else if (
            window.__quadricochetFixture!.state().phase === "running"
          ) {
            finished = true;
            clearTimeout(timeout);
            try {
              if (heldCode)
                window.dispatchEvent(
                  new KeyboardEvent("keydown", {
                    code: heldCode,
                    bubbles: true,
                  }),
                );
              resolve(window.__quadricochetFixture!.advance(ticks));
            } catch (error) {
              reject(error);
            }
          } else {
            requestAnimationFrame(wait);
          }
        };
        requestAnimationFrame(wait);
      }),
    { ticks, heldCode },
  );
}

test("browser decodes the synthetic Opus release-format fixture", async ({
  page,
}) => {
  await page.goto("/");
  const decoded = await page.evaluate(async () => {
    const response = await fetch("/tests/fixtures/synthetic-tone.opus");
    if (!response.ok) throw new Error(`Opus fixture HTTP ${response.status}`);
    const context = new AudioContext();
    try {
      const audio = await context.decodeAudioData(await response.arrayBuffer());
      return { channels: audio.numberOfChannels, duration: audio.duration };
    } finally {
      await context.close();
    }
  });
  expect(decoded.channels).toBe(1);
  expect(decoded.duration).toBeGreaterThan(0.05);
  expect(decoded.duration).toBeLessThan(0.2);
});

test("browser decodes the compressed draft sound candidates", async ({
  page,
}) => {
  await page.goto("/");
  const decoded = await page.evaluate(async () => {
    const context = new AudioContext();
    try {
      return await Promise.all(
        [
          "mech-click",
          "flipper-recording",
          "metal-clank",
          "ratchet",
          "launch-click",
          "target-tap",
          "drain-drop",
          "bank-chime",
          "rolling-noise",
        ].map(async (name) => {
          const response = await fetch(`/assets/draft-audio/${name}.opus`);
          if (!response.ok)
            throw new Error(`Sound ${name}: HTTP ${response.status}`);
          const audio = await context.decodeAudioData(
            await response.arrayBuffer(),
          );
          return { channels: audio.numberOfChannels, duration: audio.duration };
        }),
      );
    } finally {
      await context.close();
    }
  });
  expect(decoded).toHaveLength(9);
  for (const sound of decoded) {
    expect([1, 2]).toContain(sound.channels);
    expect(sound.duration).toBeGreaterThan(0);
  }
});

test("draft sounds fall back to WAV when compressed decoding fails", async ({
  page,
}) => {
  const names = [
    "mech-click",
    "flipper-recording",
    "metal-clank",
    "ratchet",
    "launch-click",
    "target-tap",
    "drain-drop",
    "bank-chime",
    "rolling-noise",
  ];
  const wavRequests: string[] = [],
    opusRequests: string[] = [],
    wavHashes: string[] = [];
  const expectedHashes = names.map((name) =>
    createHash("sha256")
      .update(
        readFileSync(
          new URL(`../../public/assets/audio/${name}.wav`, import.meta.url),
        ),
      )
      .digest("hex"),
  );
  await page.addInitScript(() => {
    const create = AudioContext.prototype.createBuffer;
    AudioContext.prototype.createBuffer = function (...args) {
      const buffer = create.apply(this, args);
      const state = window as unknown as { pcmBuffers?: number };
      state.pcmBuffers = (state.pcmBuffers ?? 0) + 1;
      return buffer;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const state = window as unknown as { startedSoundLengths?: number[] };
      (state.startedSoundLengths ??= []).push(this.buffer?.length ?? 0);
      return start.apply(this, args);
    };
  });
  page.on("request", (request) => {
    if (
      request.resourceType() === "fetch" &&
      /\.wav(?:\?|$)/.test(request.url())
    )
      wavRequests.push(request.url());
  });
  page.on("response", (response) => {
    if (
      response.request().resourceType() === "fetch" &&
      /\.wav(?:\?|$)/.test(response.url())
    )
      void response.body().then((bytes) => {
        wavHashes.push(createHash("sha256").update(bytes).digest("hex"));
      });
  });
  await page.route(/\.opus(?:\?|$)/, (route) => {
    if (route.request().resourceType() === "fetch") {
      opusRequests.push(route.request().url());
      return route.fulfill({
        status: 200,
        contentType: "audio/ogg",
        body: "invalid opus",
      });
    }
    return route.continue();
  });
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
  await expect
    .poll(() =>
      names.every((name) =>
        opusRequests.some((url) => url.includes(`${name}.opus`)),
      ),
    )
    .toBe(true);
  await expect
    .poll(() =>
      names.every((name) =>
        wavRequests.some((url) => url.includes(`${name}.wav`)),
      ),
    )
    .toBe(true);
  await expect
    .poll(() => wavHashes)
    .toEqual(expect.arrayContaining(expectedHashes));
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { pcmBuffers?: number }).pcmBuffers ?? 0,
      ),
    )
    .toBeGreaterThanOrEqual(names.length);
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
  const flipperSamples = 19404; // 0.44 seconds at the retained 44.1 kHz WAV rate.
  const before = await page.evaluate(
    (length) =>
      (
        (window as unknown as { startedSoundLengths?: number[] })
          .startedSoundLengths ?? []
      ).filter((value) => value === length).length,
    flipperSamples,
  );
  await page.keyboard.down("q");
  await expect
    .poll(() =>
      page.evaluate(
        (length) =>
          (
            (window as unknown as { startedSoundLengths?: number[] })
              .startedSoundLengths ?? []
          ).filter((value) => value === length).length,
        flipperSamples,
      ),
    )
    .toBeGreaterThan(before);
  await page.keyboard.up("q");
});
test("the jukebox plays while practice is live and stops on pause", async ({
  page,
}) => {
  // Record what the media element is asked to play without decoding audio.
  await page.addInitScript(() => {
    const log: string[] = [];
    (window as unknown as { __music: string[] }).__music = log;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      log.push(`play ${this.src.split("/").pop()}`);
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function () {
      log.push("pause");
    };
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  const ready = page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" });
  // Slow runners can miss presses sent before the lobby listens; retry.
  for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
    for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await ready.click();
  const music = () =>
    page.evaluate(() => (window as unknown as { __music: string[] }).__music);
  expect(await music()).toEqual([]);
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect
    .poll(music)
    .toContainEqual(
      expect.stringMatching(/^play music-rock-and-roll\.(opus|wav)$/),
    );
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await expect.poll(async () => (await music()).at(-1)).toBe("pause");
});

test("keyboard practice lobby, pause and exit", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  const seat = page.locator('[data-player="1"]');
  await expect(seat.getByRole("button", { name: "Ready" })).toBeDisabled();
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await seat.getByRole("button", { name: "Ready" }).click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  const bounds = await page.evaluate(() => {
    const frame = document
      .querySelector("[data-frame]")!
      .getBoundingClientRect();
    const topHud = document
      .querySelector("[data-hud]")!
      .getBoundingClientRect();
    const bottomHud = document
      .querySelector("[data-hud-bottom]")!
      .getBoundingClientRect();
    const actions = document
      .querySelector(".game-actions")!
      .getBoundingClientRect();
    return {
      scrollY: window.scrollY,
      frameTop: frame.top,
      topHudTop: topHud.top,
      bottomHudBottom: bottomHud.bottom,
      actionsBottom: actions.bottom,
      viewport: window.innerHeight,
    };
  });
  expect(bounds.scrollY).toBe(0);
  expect(bounds.frameTop).toBeGreaterThanOrEqual(0);
  expect(bounds.topHudTop).toBeGreaterThanOrEqual(0);
  expect(bounds.bottomHudBottom).toBeLessThanOrEqual(bounds.viewport);
  expect(bounds.actionsBottom).toBeLessThanOrEqual(bounds.viewport);
  await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.waitForTimeout(200);
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ready player 1" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-overlay]")).toContainText(/^[123]$/);
  await page.getByRole("button", { name: "Exit to lobby" }).click();
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

async function readySeats(page: Page, seats: readonly number[]) {
  const keys = [
    ["q", "w", "e"],
    ["u", "i", "o"],
    ["j", "k", "l"],
    ["a", "s", "d"],
  ];
  for (const seat of seats) {
    const ready = page
      .locator(`[data-player="${seat}"]`)
      .getByRole("button", { name: "Ready" });
    await expect(ready).toBeVisible();
    // A press right after load can be missed; repeat the test sequence.
    for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
      for (const key of keys[seat - 1]) await page.keyboard.press(key);
    await ready.click();
  }
}

test("practice shows only its seat's plate and ownership colors", async ({
  page,
}) => {
  await page.goto("/");
  await readySeats(page, [1]);
  await page.getByRole("button", { name: "Start practice" }).click();
  const plates = page.locator(".score-plate");
  await expect(plates).toHaveCount(1);
  await expect(plates).toContainText("▲ Player 1 Amber");
  await expect(plates.locator(".enamel")).toHaveCSS(
    "background-image",
    /enamel-amber-triangle-v1\.png/,
  );
  await expect(page.locator("[data-clock]")).toHaveText(/^\d+:\d\d$/);
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 15000 });
  // The ball marker carries the controlling seat's palette color.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const marker = document.querySelector<HTMLElement>(
            ".ball-marker:not([hidden])",
          );
          if (!marker || marker.textContent !== "1") return null;
          return getComputedStyle(marker).backgroundColor;
        }),
      { timeout: 10000 },
    )
    .toBe("rgb(232, 170, 67)");
});

test("the cabinet HUD places four corner plates and dims only panels", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto("/");
  await readySeats(page, [1, 2, 3, 4]);
  await page.getByRole("button", { name: "Start four-player match" }).click();
  for (const [seat, rail] of [
    [1, "[data-hud]"],
    [2, "[data-hud]"],
    [4, "[data-hud-bottom]"],
    [3, "[data-hud-bottom]"],
  ] as const)
    await expect(
      page.locator(`${rail} .score-plate[data-seat-color="${seat}"]`),
    ).toHaveCount(1);
  await expect(page.locator("[data-clock]")).toHaveText("3:00");

  // The countdown numeral is rebuilt only when it changes, not every frame.
  await expect(page.locator(".countdown-dial")).toHaveText(/^[123]$/);
  const reused = await page.evaluate(async () => {
    const first = document.querySelector(".countdown-dial");
    const numeral = first?.textContent;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const second = document.querySelector(".countdown-dial");
    return second === first || second?.textContent !== numeral;
  });
  expect(reused).toBe(true);
  const overlay = page.locator("[data-overlay]");
  await expect(overlay).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  await expect(overlay).toBeEmpty({ timeout: 15000 });
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await expect(overlay).toHaveCSS("background-color", "rgba(18, 11, 6, 0.5)");
  for (const key of ["e", "o", "l", "d"]) await page.keyboard.press(key);
  await expect(overlay).toContainText(/^[123]$/);
  await expect(overlay).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

test("pause help shares the lobby rules and stays open while seats ready", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto("/");
  await expect(page.locator(".lobby details")).toContainText(
    "a drain costs the defending corner 1,000 points",
  );
  await readySeats(page, [1, 2, 3, 4]);
  await page.getByRole("button", { name: "Start four-player match" }).click();
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 15000 });
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const help = page.getByRole("button", { name: "How to play" });
  await expect(help).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#pause-help")).toBeHidden();
  await help.click();
  const hide = page.getByRole("button", { name: "Hide help" });
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#pause-help")).toContainText(
    "2,000-point attack bonus",
  );
  // Readying a seat rebuilds the pause panel; the help must stay open.
  await page.keyboard.press("e");
  await expect(page.getByRole("button", { name: "Ready ✓" })).toHaveCount(1);
  await expect(page.locator("#pause-help")).toBeVisible();
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  await hide.click();
  await expect(page.locator("#pause-help")).toBeHidden();
});

test("quick mute works when the browser blocks storage", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage is disabled", "SecurityError");
      },
    });
  });
  await page.goto("/");
  await readySeats(page, [1]);
  await page.getByRole("button", { name: "Start practice" }).click();
  const mute = page.getByRole("button", { name: "Mute", exact: true });
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("lobby match actions fit a 720p viewport", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Start four-player match" }),
  ).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByRole("button", { name: "Settings", exact: true }),
  ).toBeInViewport({ ratio: 1 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    ),
  ).toBe(true);
});

test("quick practice starts the selected corner without a control diagnostic", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Corner", exact: true })
    .selectOption("2");
  await page.getByRole("button", { name: "Quick practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await expect
    .poll(
      () => page.evaluate(() => window.__quadricochetFixture!.state().phase),
      { timeout: 15000 },
    )
    .toBe("running");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Ready player 2" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Ready player 1" }),
  ).toHaveCount(0);
});

test("reduce flashes and trails disables game UI motion", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel("Reduce flashes and trails").check();
  await page.getByRole("button", { name: "Back to lobby" }).click();
  await page.getByRole("button", { name: "Quick practice" }).click();
  const shell = page.locator(".game-shell");
  await expect(shell).toHaveClass(/\breduced-effects\b/);
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  // Main has no built-in game UI animation yet, so probe the opt-out with a
  // representative pulsing, transitioning overlay element.
  const probe = () =>
    page.evaluate(() => {
      const element = document.createElement("div");
      element.style.animation = "probe-pulse 1s infinite";
      element.style.transition = "opacity 300ms";
      document.querySelector("[data-overlay]")!.append(element);
      const style = getComputedStyle(element);
      const result = {
        animation: style.animationName,
        transition: style.transitionDuration,
      };
      element.remove();
      return result;
    });
  expect(await probe()).toEqual({ animation: "none", transition: "0s" });
  await shell.evaluate((element) =>
    element.classList.remove("reduced-effects"),
  );
  expect(await probe()).toEqual({
    animation: "probe-pulse",
    transition: "0.3s",
  });
});

test("settings categories are compact, keyboard navigable, and preserve controls", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByLabel("Quality")).toBeVisible();
  const audioTab = page.getByRole("tab", { name: "Audio & Display" });
  await audioTab.hover();
  // The selected tab keeps its red enamel plate while hovered.
  await expect(audioTab).toHaveCSS("background-color", "rgb(195, 48, 30)");
  await expect(
    page.getByRole("button", { name: "Player 1 left: Q (KeyQ)" }),
  ).toBeHidden();
  await page.getByRole("tab", { name: "Keyboard" }).click();
  await expect(
    page.getByRole("button", { name: "Player 1 left: Q (KeyQ)" }),
  ).toBeVisible();
  // Every mapping's accessible name contains its visible text (WCAG 2.5.3).
  for (const binding of await page.locator("[data-binding-action]").all()) {
    const visible = (await binding.innerText()).replace(/\s+/g, " ").trim();
    expect(await binding.getAttribute("aria-label")).toContain(visible);
  }
  await expect(page.getByLabel("Quality")).toBeHidden();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Gamepads" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByLabel("Player 1 left primary", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to lobby" }).click();
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
});

test("keyboard remapping persists and is used by the lobby", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Keyboard" }).click();
  await page.getByRole("button", { name: "Player 1 left: Q (KeyQ)" }).click();
  await page.keyboard.press("z");
  await expect(
    page.getByRole("button", { name: "Player 1 left: Z (KeyZ)" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Back to lobby" }).click();
  const seat = page.locator('[data-player="1"]');
  await expect(seat).toContainText("left (Z)");
  for (const key of ["z", "w", "e"]) await page.keyboard.press(key);
  await expect(seat.getByRole("button", { name: "Ready" })).toBeEnabled();
  await page.reload();
  await expect(page.locator('[data-player="1"]')).toContainText("left (Z)");
});

test("keyboard mappings show keycap labels and highlight capture", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Keyboard" }).click();
  const left = page.getByRole("button", { name: "Player 1 left: Q (KeyQ)" });
  await expect(left).toHaveText("left: Q");
  await left.click();
  await expect(left).toHaveClass(/\bcapturing\b/);
  // The highlight uses the shared seat palette (P1 amber, #e8aa43).
  await expect(left).toHaveCSS("background-color", "rgb(232, 170, 67)");
  await page.keyboard.press("ArrowLeft");
  const remappedLeft = page.getByRole("button", {
    name: "Player 1 left: Left arrow (ArrowLeft)",
  });
  await expect(remappedLeft).toHaveText("left: Left arrow");
  await expect(remappedLeft).not.toHaveClass(/\bcapturing\b/);
  await page.getByRole("button", { name: "Player 1 right: W (KeyW)" }).click();
  await page.keyboard.press("Numpad1");
  await expect(
    page.getByRole("button", { name: "Player 1 right: Numpad 1 (Numpad1)" }),
  ).toHaveText("right: Numpad 1");
  await page.getByRole("button", { name: "Player 1 launch: E (KeyE)" }).click();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: "Player 1 launch: Space" }),
  ).toHaveText("launch: Space");
});

test("keyboard remapping keeps focus and identifies its seat", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Keyboard" }).click();
  const binding = page.getByRole("button", { name: "Player 1 left: Q (KeyQ)" });
  await binding.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("status")).toContainText(
    "reserved for menu navigation",
  );
  await expect(binding).toBeFocused();
  await page.keyboard.press("w");
  await expect(page.getByRole("status")).toContainText("already assigned");
  await expect(binding).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Player 1 left: Q (KeyQ)" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Reset mappings" }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Reset mappings" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Player 1 left: Q (KeyQ)" }).click();
  await page.getByRole("tab", { name: "Gamepads" }).click();
  await page.getByRole("button", { name: "Reset gamepad mappings" }).click();
  await page.getByRole("tab", { name: "Keyboard" }).click();
  await page.keyboard.press("z");
  await expect(
    page.getByRole("button", { name: "Player 1 left: Q (KeyQ)" }),
  ).toBeVisible();
});

test("remapping cancels when the player selects another setting", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Keyboard" }).click();
  const binding = page.getByRole("button", { name: "Player 1 left: Q (KeyQ)" });
  await binding.click();
  await page.getByRole("tab", { name: "Audio & Display" }).click();
  const quality = page.getByLabel("Quality");
  await quality.click();
  await expect(page.getByRole("status")).toContainText("Remapping cancelled");
  await quality.selectOption("low");
  await page.keyboard.press("z");
  await page.getByRole("tab", { name: "Keyboard" }).click();
  await expect(binding).toBeVisible();
  await binding.click();
  await page.keyboard.press("z");
  await expect(
    page.getByRole("button", { name: "Player 1 left: Z (KeyZ)" }),
  ).toBeFocused();
  await page.getByRole("tab", { name: "Keyboard" }).click();
  await page.getByRole("button", { name: "Back to lobby" }).click();
  await expect(page.locator('[data-player="1"]')).toContainText("left (Z)");
});

test("remapping activated without a pointer cancels on focus change", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Keyboard" }).click();
  const binding = page.getByRole("button", { name: "Player 1 left: Q (KeyQ)" });
  const other = page.getByRole("button", { name: "Back to lobby" });
  await other.focus();
  await binding.evaluate((button: HTMLButtonElement) => button.click());
  await expect(binding).toBeFocused();
  await expect(binding).toHaveClass(/\bcapturing\b/);
  await other.focus();
  await expect(page.getByRole("status")).toContainText("Remapping cancelled");
  await expect(binding).not.toHaveClass(/\bcapturing\b/);
  await page.keyboard.press("z");
  await expect(other).toBeFocused();
  await expect(binding).toBeVisible();
  await page.getByRole("button", { name: "Back to lobby" }).click();
  await page.reload();
  await expect(page.locator('[data-player="1"]')).toContainText("left (Q)");
});

test("a remapped space launch does not activate a focused game button", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Keyboard" }).click();
  await page.getByRole("button", { name: "Player 1 launch: E (KeyE)" }).click();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: "Player 1 launch: Space" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Back to lobby" }).click();
  for (const key of ["q", "w", "Space"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await page
    .locator("[data-frame] canvas")
    .evaluate((canvas) => canvas.setAttribute("data-original", "yes"));
  await page.getByRole("button", { name: "Reset practice" }).focus();
  await page.keyboard.press("Space");
  await expect(
    page.locator('[data-frame] canvas[data-original="yes"]'),
  ).toHaveCount(1);
});

test("a repeated held launch after blur does not acknowledge a paused seat", async ({
  page,
}) => {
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
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "e",
        code: "KeyE",
        repeat: true,
        bubbles: true,
      }),
    );
  });
  await page.waitForTimeout(100);
  await expect(
    page.getByRole("button", { name: "Ready player 1" }),
  ).toBeEnabled();
  await page.keyboard.press("e");
  await expect(page.locator("[data-overlay]")).toContainText(/^[123]$/);
});

test("a tap after countdown is applied on the first simulation tick", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.evaluate(() => {
    let overlay: Element | null = null;
    let sawCountdown = false;
    const inspect = () => {
      overlay ??= document.querySelector("[data-overlay]");
      if (!overlay) return;
      const value = overlay.textContent?.trim() ?? "";
      if (/^[123]$/.test(value)) sawCountdown = true;
      if (sawCountdown && value === "") {
        observer.disconnect();
        window.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "q",
            code: "KeyQ",
            bubbles: true,
          }),
        );
        window.dispatchEvent(
          new KeyboardEvent("keyup", { key: "q", code: "KeyQ", bubbles: true }),
        );
      }
    };
    const observer = new MutationObserver(inspect);
    observer.observe(document, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    inspect();
  });
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          window
            .__quadricochetFixture!.appliedCommands()
            .some(
              (command) =>
                command.player === 1 &&
                command.action === "left" &&
                command.pressed,
            ),
        ),
      { timeout: 10000 },
    )
    .toBe(true);
  const edges = await page.evaluate(() =>
    window
      .__quadricochetFixture!.appliedCommands()
      .filter((command) => command.player === 1 && command.action === "left"),
  );
  expect(edges.map(({ tick, pressed }) => [tick, pressed])).toEqual([
    [0, false],
    [0, true],
    [0, false],
  ]);
});

test("held flipper survives lobby start and practice reset", async ({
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
  await page.keyboard.down("e");
  await page.getByRole("button", { name: "Start practice" }).click();
  const firstCommand = () =>
    page.evaluate(
      () =>
        window
          .__quadricochetFixture!.appliedCommands()
          .find(
            (command) => command.player === 1 && command.action === "left",
          ) ?? null,
    );
  await expect
    .poll(firstCommand, { timeout: 10000 })
    .toMatchObject({ tick: 0, pressed: true });
  const initialLaunch = () =>
    page.evaluate(() =>
      window
        .__quadricochetFixture!.appliedCommands()
        .find((command) => command.player === 1 && command.action === "launch"),
    );
  expect(await initialLaunch()).toMatchObject({ tick: 0, pressed: false });
  await page.keyboard.up("e");
  await page.keyboard.down("e");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__quadricochetFixture!.appliedCommands()
            .filter(
              (command) => command.player === 1 && command.action === "launch",
            )
            .at(-1)?.pressed,
      ),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Reset practice" }).click();
  await expect
    .poll(firstCommand, { timeout: 10000 })
    .toMatchObject({ tick: 0, pressed: true });
  expect(await initialLaunch()).toMatchObject({ tick: 0, pressed: false });
  await page.keyboard.up("q");
  await page.keyboard.up("e");
});

test("repeated practice resets release their WebGL contexts", async ({
  page,
}) => {
  // Detached canvases are only reclaimed by garbage collection, which is
  // too late and unobservable. Retaining every context the page creates
  // makes a leak deterministic: a disposed view must have lost its context.
  await page.addInitScript(() => {
    const contexts: WebGL2RenderingContext[] = [];
    (window as unknown as { __webglContexts: unknown }).__webglContexts =
      contexts;
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof getContext>
    ) {
      const context = getContext.apply(this, args);
      if (args[0] === "webgl2" && context)
        contexts.push(context as WebGL2RenderingContext);
      return context;
    } as typeof getContext;
  });
  const resets = 10;
  test.setTimeout(120000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Quick practice" }).click();
  const canvas = page.locator("[data-frame] canvas");
  await expect(canvas).toBeVisible();
  for (let reset = 0; reset < resets; reset++) {
    await page.getByRole("button", { name: "Reset practice" }).click();
    await expect(canvas).toHaveCount(1);
  }
  await expect(canvas).toBeVisible();
  await expect
    .poll(
      () => page.evaluate(() => window.__quadricochetFixture!.state().phase),
      { timeout: 15000 },
    )
    .toBe("running");
  const before = await page.evaluate(
    () => window.__quadricochetFixture!.state().tick,
  );
  await expect
    .poll(() => page.evaluate(() => window.__quadricochetFixture!.state().tick))
    .toBeGreaterThan(before);
  await expect(page.getByText("Game stopped")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
  const lost = await page.evaluate(() =>
    (
      window as unknown as { __webglContexts: WebGL2RenderingContext[] }
    ).__webglContexts.map((context) => context.isContextLost()),
  );
  expect(lost).toEqual([...Array<boolean>(resets).fill(true), false]);
});

test("fresh games carry a held gamepad flipper but require launch to be released", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      failNext: false,
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    (window as unknown as { testPad: typeof state }).testPad = state;
    Object.defineProperty(navigator, "getGamepads", {
      value: () => {
        if (state.failNext) {
          state.failNext = false;
          throw new Error("temporarily unavailable");
        }
        return [{ index: 0, buttons: state.buttons }];
      },
    });
  });
  await page.goto("/");
  const seat = page.locator('[data-player="1"]');
  await expect(
    seat.locator('[data-device] option[value="gamepad:0"]'),
  ).toHaveCount(1);
  await seat.locator("[data-device]").selectOption("gamepad:0");
  const setButton = (index: number, pressed: boolean) =>
    page.evaluate(
      ({ index, pressed }) => {
        const button = (
          window as unknown as {
            testPad: { buttons: { pressed: boolean; value: number }[] };
          }
        ).testPad.buttons[index];
        button.pressed = pressed;
        button.value = pressed ? 1 : 0;
      },
      { index, pressed },
    );
  for (const [index, action] of [
    [4, "left"],
    [5, "right"],
    [0, "launch"],
  ] as const) {
    await setButton(index, true);
    await expect(seat.locator(`[data-check="${action}"]`)).toHaveClass(
      /tested/,
    );
    await setButton(index, false);
    await expect(seat.locator(`[data-check="${action}"]`)).not.toHaveClass(
      /active/,
    );
  }
  await seat.getByRole("button", { name: "Ready" }).click();
  await page.evaluate(() => {
    const button = (
      window as unknown as {
        testPad: { buttons: { pressed: boolean; value: number }[] };
      }
    ).testPad.buttons[6];
    button.pressed = false;
    button.value = 0.6;
  });
  await expect(seat.locator('[data-check="left"]')).toHaveClass(/active/);
  await page.evaluate(() => {
    (
      window as unknown as { testPad: { buttons: { value: number }[] } }
    ).testPad.buttons[6].value = 0.45;
  });
  await page.waitForTimeout(100);
  await expect(seat.locator('[data-check="left"]')).toHaveClass(/active/);
  await setButton(0, true);
  await expect(seat.locator('[data-check="launch"]')).toHaveClass(/active/);
  const setLaunchValue = (value: number, pressed = false) =>
    page.evaluate(
      ({ value, pressed }) => {
        const button = (
          window as unknown as {
            testPad: { buttons: { pressed: boolean; value: number }[] };
          }
        ).testPad.buttons[0];
        button.pressed = pressed;
        button.value = value;
      },
      { value, pressed },
    );
  await setLaunchValue(0.45);
  await page.waitForTimeout(100);
  await expect(seat.locator('[data-check="launch"]')).toHaveClass(/active/);
  await page.evaluate(() => {
    (window as unknown as { testPad: { failNext: boolean } }).testPad.failNext =
      true;
    document.querySelector<HTMLButtonElement>("[data-practice]")!.click();
  });
  const first = (action: "left" | "launch") =>
    page.evaluate(
      (action) =>
        window
          .__quadricochetFixture!.appliedCommands()
          .find(
            (command) => command.player === 1 && command.action === action,
          ) ?? null,
      action,
    );
  await expect
    .poll(() => first("left"), { timeout: 10000 })
    .toMatchObject({ tick: 0, pressed: true });
  expect(await first("launch")).toMatchObject({ tick: 0, pressed: false });
  await setButton(0, false);
  await page.waitForTimeout(100);
  await setButton(0, true);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__quadricochetFixture!.appliedCommands()
            .filter(
              (command) => command.player === 1 && command.action === "launch",
            )
            .at(-1)?.pressed,
      ),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Reset practice" }).click();
  await expect
    .poll(() => first("left"), { timeout: 10000 })
    .toMatchObject({ tick: 0, pressed: true });
  expect(await first("launch")).toMatchObject({ tick: 0, pressed: false });
  await setButton(0, false);
  await page.waitForTimeout(100);
  await setLaunchValue(0.5, true);
  await page.waitForTimeout(100);
  await page.getByRole("button", { name: "Reset practice" }).click();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await setLaunchValue(0);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await setLaunchValue(0.6);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__quadricochetFixture!.appliedCommands()
            .filter(
              (command) => command.player === 1 && command.action === "launch",
            )
            .at(-1)?.pressed,
      ),
    )
    .toBe(true);
  await setButton(0, false);
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    const state = (
      window as unknown as {
        testPad: {
          failNext: boolean;
          buttons: { pressed: boolean; value: number }[];
        };
      }
    ).testPad;
    state.buttons[0] = { pressed: true, value: 1 };
    state.failNext = true;
    document.querySelector<HTMLButtonElement>("[data-reset]")!.click();
  });
  await expect
    .poll(() => first("launch"), { timeout: 10000 })
    .toMatchObject({ tick: 0, pressed: false });
});

test("a gamepad reconnected before the first launch still releases an inherited hold", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      failures: 0,
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    (window as unknown as { testPad: typeof state }).testPad = state;
    Object.defineProperty(navigator, "getGamepads", {
      value: () => {
        if (state.failures > 0) {
          state.failures--;
          throw new Error("temporarily unavailable");
        }
        return [{ index: 0, buttons: state.buttons }];
      },
    });
  });
  await page.goto("/");
  const seat = page.locator('[data-player="1"]');
  await expect(
    seat.locator('[data-device] option[value="gamepad:0"]'),
  ).toHaveCount(1);
  await seat.locator("[data-device]").selectOption("gamepad:0");
  for (const [index, action] of [
    [4, "left"],
    [5, "right"],
    [0, "launch"],
  ] as const) {
    await page.evaluate((index) => {
      const b = (
        window as unknown as {
          testPad: { buttons: { pressed: boolean; value: number }[] };
        }
      ).testPad.buttons[index];
      b.pressed = true;
      b.value = 1;
    }, index);
    await expect(seat.locator(`[data-check="${action}"]`)).toHaveClass(
      /tested/,
    );
    await page.evaluate((index) => {
      const b = (
        window as unknown as {
          testPad: { buttons: { pressed: boolean; value: number }[] };
        }
      ).testPad.buttons[index];
      b.pressed = false;
      b.value = 0;
    }, index);
    await expect(seat.locator(`[data-check="${action}"]`)).not.toHaveClass(
      /active/,
    );
  }
  await seat.getByRole("button", { name: "Ready" }).click();
  await page.evaluate(() => {
    const state = (
      window as unknown as {
        testPad: {
          failures: number;
          buttons: { pressed: boolean; value: number }[];
        };
      }
    ).testPad;
    state.buttons[0] = { pressed: true, value: 1 };
    state.failures = 2;
    document.querySelector<HTMLButtonElement>("[data-practice]")!.click();
  });
  await expect(page.getByText(/controller disconnected/i)).toBeVisible();
  const picker = page.locator('[data-pause-player="1"] select');
  await expect(picker.locator('option[value="gamepad:0"]')).toHaveCount(1);
  await picker.selectOption("gamepad:0");
  await page.getByRole("button", { name: "Ready player 1" }).click();
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            window
              .__quadricochetFixture!.appliedCommands()
              .find(
                (command) =>
                  command.player === 1 && command.action === "launch",
              ) ?? null,
        ),
      { timeout: 10000 },
    )
    .toMatchObject({ tick: 0, pressed: false });
});

test("disconnecting one seat preserves another seat's held analog flipper", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      connected: [true, true],
      buttons: Array.from({ length: 2 }, () =>
        Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
      ),
    };
    (window as unknown as { twoPads: typeof state }).twoPads = state;
    Object.defineProperty(navigator, "getGamepads", {
      value: () =>
        state.connected.map((connected, index) =>
          connected ? { index, buttons: state.buttons[index] } : null,
        ),
    });
  });
  await page.goto("/");
  const seats = [1, 2, 3, 4].map((player) =>
    page.locator(`[data-player="${player}"]`),
  );
  await expect(
    seats[0].locator('[data-device] option[value="gamepad:0"]'),
  ).toHaveCount(1);
  await seats[0].locator("[data-device]").selectOption("gamepad:0");
  await seats[1].locator("[data-device]").selectOption("gamepad:1");
  for (let pad = 0; pad < 2; pad++)
    for (const [index, action] of [
      [4, "left"],
      [5, "right"],
      [0, "launch"],
    ] as const) {
      await page.evaluate(
        ({ pad, index, pressed }) => {
          const button = (
            window as unknown as {
              twoPads: { buttons: { pressed: boolean; value: number }[][] };
            }
          ).twoPads.buttons[pad][index];
          button.pressed = pressed;
          button.value = pressed ? 1 : 0;
        },
        { pad, index, pressed: true },
      );
      await expect(seats[pad].locator(`[data-check="${action}"]`)).toHaveClass(
        /tested/,
      );
      await page.evaluate(
        ({ pad, index }) => {
          const button = (
            window as unknown as {
              twoPads: { buttons: { pressed: boolean; value: number }[][] };
            }
          ).twoPads.buttons[pad][index];
          button.pressed = false;
          button.value = 0;
        },
        { pad, index },
      );
      await expect(
        seats[pad].locator(`[data-check="${action}"]`),
      ).not.toHaveClass(/active/);
    }
  for (const key of ["j", "k", "l", "a", "s", "d"])
    await page.keyboard.press(key);
  for (const seat of seats)
    await seat.getByRole("button", { name: "Ready" }).click();
  await page.getByRole("button", { name: "Start four-player match" }).click();
  await expect
    .poll(
      () =>
        page.evaluate(
          () => window.__quadricochetFixture!.appliedCommands().length,
        ),
      { timeout: 10000 },
    )
    .toBeGreaterThan(0);
  await page.evaluate(() => {
    (
      window as unknown as { twoPads: { buttons: { value: number }[][] } }
    ).twoPads.buttons[1][6].value = 0.6;
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        window
          .__quadricochetFixture!.appliedCommands()
          .some(
            (command) =>
              command.player === 2 &&
              command.action === "left" &&
              command.pressed,
          ),
      ),
    )
    .toBe(true);
  await page.evaluate(() => {
    (
      window as unknown as { twoPads: { buttons: { value: number }[][] } }
    ).twoPads.buttons[1][6].value = 0.45;
  });
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    (
      window as unknown as { twoPads: { connected: boolean[] } }
    ).twoPads.connected[0] = false;
    const event = new Event("gamepaddisconnected");
    Object.defineProperty(event, "gamepad", { value: { index: 0 } });
    window.dispatchEvent(event);
  });
  await expect(page.getByText(/controller disconnected/i)).toBeVisible();
  await page
    .locator('[data-pause-player="1"] select')
    .selectOption("keyboard:1");
  for (const player of [1, 2, 3, 4])
    await page.getByRole("button", { name: `Ready player ${player}` }).click();
  const before = await page.evaluate(
    () => window.__quadricochetFixture!.appliedCommands().length,
  );
  await expect
    .poll(
      () =>
        page.evaluate(
          (before) =>
            window
              .__quadricochetFixture!.appliedCommands()
              .slice(before)
              .some(
                (command) =>
                  command.player === 2 &&
                  command.action === "left" &&
                  command.pressed,
              ),
          before,
        ),
      { timeout: 10000 },
    )
    .toBe(true);
});

test("a repeat after lobby blur does not restore a held flipper", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator('[data-player="1"] [data-device]')).toBeVisible();
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "q",
        code: "KeyQ",
        repeat: true,
        bubbles: true,
      }),
    );
  });
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            window
              .__quadricochetFixture!.appliedCommands()
              .find(
                (command) => command.player === 1 && command.action === "left",
              ) ?? null,
        ),
      { timeout: 10000 },
    )
    .toMatchObject({ tick: 0, pressed: false });
});

test("a held remapped flipper from a pause picker resumes without acknowledging", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Keyboard" }).click();
  await page.getByRole("button", { name: "Player 1 left: Q (KeyQ)" }).click();
  await page.keyboard.press("ArrowDown");
  await page.getByRole("button", { name: "Back to lobby" }).click();
  for (const key of ["ArrowDown", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect
    .poll(
      () =>
        page.evaluate(
          () => window.__quadricochetFixture!.appliedCommands().length,
        ),
      { timeout: 10000 },
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const picker = page.locator('[data-pause-player="1"] select');
  await picker.dispatchEvent("keydown", {
    key: "ArrowDown",
    code: "ArrowDown",
    bubbles: true,
  });
  await expect(
    page.getByRole("button", { name: "Ready player 1" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Ready player 1" }).click();
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          window
            .__quadricochetFixture!.appliedCommands()
            .some(
              (command) =>
                command.player === 1 &&
                command.action === "left" &&
                command.pressed,
            ),
        ),
      { timeout: 10000 },
    )
    .toBe(true);
  await page.evaluate(() =>
    window.dispatchEvent(
      new KeyboardEvent("keyup", {
        key: "ArrowDown",
        code: "ArrowDown",
        bubbles: true,
      }),
    ),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window
            .__quadricochetFixture!.appliedCommands()
            .filter(
              (command) => command.player === 1 && command.action === "left",
            )
            .at(-1)?.pressed,
      ),
    )
    .toBe(false);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await picker.dispatchEvent("keydown", {
    key: "ArrowDown",
    code: "ArrowDown",
    bubbles: true,
  });
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await picker.dispatchEvent("keydown", {
    key: "ArrowDown",
    code: "ArrowDown",
    repeat: true,
    bubbles: true,
  });
  const previousCount = await page.evaluate(
    () => window.__quadricochetFixture!.appliedCommands().length,
  );
  await page.getByRole("button", { name: "Ready player 1" }).click();
  await expect
    .poll(
      () =>
        page.evaluate(
          () => window.__quadricochetFixture!.appliedCommands().length,
        ),
      { timeout: 10000 },
    )
    .toBeGreaterThan(previousCount);
  const resumed = await page.evaluate(
    (count) => window.__quadricochetFixture!.appliedCommands().slice(count),
    previousCount,
  );
  expect(
    resumed.filter(
      (command) => command.player === 1 && command.action === "left",
    ),
  ).toEqual([expect.objectContaining({ pressed: false })]);
});

test("arrow navigation in a device picker does not ready a remapped player", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Keyboard" }).click();
  await page.getByRole("button", { name: "Player 1 launch: E (KeyE)" }).click();
  await page.keyboard.press("ArrowDown");
  await page.getByRole("button", { name: "Back to lobby" }).click();
  for (const key of ["q", "w", "ArrowDown"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.locator('[data-pause-player="1"] select').focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("button", { name: "Ready player 1" }),
  ).toBeEnabled();
});

test("a practice reset after a disconnect waits for the seat to be reassigned", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      connected: true,
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    (window as unknown as { testPad: typeof state }).testPad = state;
    Object.defineProperty(navigator, "getGamepads", {
      value: () =>
        state.connected ? [{ index: 0, buttons: state.buttons }] : [],
    });
  });
  const press = (index: number, pressed: boolean) =>
    page.evaluate(
      ([i, down]) => {
        const button = (
          window as unknown as {
            testPad: { buttons: { pressed: boolean; value: number }[] };
          }
        ).testPad.buttons[i];
        button.pressed = down;
        button.value = down ? 1 : 0;
      },
      [index, pressed] as const,
    );
  await page.goto("/");
  const seat = page.locator('[data-player="1"]');
  await seat.locator("[data-device]").selectOption("gamepad:0");
  for (const index of [4, 5, 0]) {
    await press(index, true);
    await page.waitForTimeout(100);
    await press(index, false);
    await page.waitForTimeout(100);
  }
  await seat.getByRole("button", { name: "Ready" }).click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await page.evaluate(() => {
    const event = new Event("gamepaddisconnected");
    Object.defineProperty(event, "gamepad", { value: { index: 0 } });
    window.dispatchEvent(event);
  });
  await expect(page.getByText(/controller disconnected/i)).toBeVisible();
  await page.getByRole("button", { name: "Reset practice" }).click();
  // The new session must not start with nobody at the seat's controls.
  await expect(page.getByText(/controller disconnected/i)).toBeVisible();
  await page.waitForTimeout(4000);
  expect(
    await page.evaluate(() => window.__quadricochetFixture!.state()),
  ).toEqual({ tick: 0, phase: "ready" });
  await page
    .locator('[data-pause-player="1"] select')
    .selectOption("gamepad:0");
  await page.getByRole("button", { name: "Ready player 1" }).click();
  await expect
    .poll(
      () => page.evaluate(() => window.__quadricochetFixture!.state().phase),
      {
        timeout: 10000,
      },
    )
    .toBe("running");
});

test("gamepad menu pauses practice and disconnect requires reassignment", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      connected: true,
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    (window as unknown as { testPad: typeof state }).testPad = state;
    Object.defineProperty(navigator, "getGamepads", {
      value: () =>
        state.connected ? [{ index: 0, buttons: state.buttons }] : [],
    });
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  const seat = page.locator('[data-player="1"]');
  await seat.locator("[data-device]").selectOption("gamepad:0");
  for (const index of [4, 5, 0]) {
    await page.evaluate((i) => {
      const b = (
        window as unknown as {
          testPad: { buttons: { pressed: boolean; value: number }[] };
        }
      ).testPad.buttons[i];
      b.pressed = true;
      b.value = 1;
    }, index);
    await page.waitForTimeout(100);
    await page.evaluate((i) => {
      const b = (
        window as unknown as {
          testPad: { buttons: { pressed: boolean; value: number }[] };
        }
      ).testPad.buttons[i];
      b.pressed = false;
      b.value = 0;
    }, index);
    await page.waitForTimeout(100);
  }
  await seat.getByRole("button", { name: "Ready" }).click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await page.evaluate(() => {
    (
      window as unknown as { testPad: { buttons: { pressed: boolean }[] } }
    ).testPad.buttons[9].pressed = true;
  });
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  // A disconnect event must invalidate the seat even if the same index is
  // already populated again before the next animation-frame poll.
  await page.evaluate(() => {
    const event = new Event("gamepaddisconnected");
    Object.defineProperty(event, "gamepad", { value: { index: 0 } });
    window.dispatchEvent(event);
  });
  await expect(page.getByText(/controller disconnected/i)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Ready player 1" }),
  ).toBeDisabled();
  await page.evaluate(() => {
    const state = (
      window as unknown as {
        testPad: {
          connected: boolean;
          buttons: { pressed: boolean; value: number }[];
        };
      }
    ).testPad;
    state.connected = true;
    state.buttons[0] = { pressed: false, value: 0.45 };
  });
  const reassignment = page.locator('[data-pause-player="1"] select');
  await expect(reassignment.locator('option[value="gamepad:0"]')).toHaveCount(
    1,
  );
  await reassignment.selectOption("gamepad:0");
  await expect(page.locator('[data-pause-player="1"] select')).toBeFocused();
  await page.evaluate(() => {
    (
      window as unknown as { testPad: { buttons: { value: number }[] } }
    ).testPad.buttons[0].value = 0.6;
  });
  await page.waitForTimeout(100);
  await expect(
    page.getByRole("button", { name: "Ready player 1" }),
  ).toBeVisible();
  await page.evaluate(() => {
    (
      window as unknown as { testPad: { buttons: { value: number }[] } }
    ).testPad.buttons[0].value = 0.4;
  });
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    (
      window as unknown as { testPad: { buttons: { value: number }[] } }
    ).testPad.buttons[0].value = 0.6;
  });
  // The gamepad alone readies the seat and starts the resume countdown.
  await expect(page.locator("[data-overlay]")).toContainText(/^[123]$/);
});

test("disconnecting an unassigned gamepad updates the pause device list", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      connected: true,
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    (window as unknown as { sparePad: typeof state }).sparePad = state;
    Object.defineProperty(navigator, "getGamepads", {
      value: () =>
        state.connected ? [{ index: 1, buttons: state.buttons }] : [],
    });
  });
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
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const device = page.locator('[data-pause-player="1"] select');
  await expect(device.locator('option[value="gamepad:1"]')).toHaveCount(1);
  await device.focus();
  await page.evaluate(() => {
    (
      window as unknown as { sparePad: { connected: boolean } }
    ).sparePad.connected = false;
    const event = new Event("gamepaddisconnected");
    Object.defineProperty(event, "gamepad", { value: { index: 1 } });
    window.dispatchEvent(event);
  });
  await expect(device.locator('option[value="gamepad:1"]')).toHaveCount(0);
  await expect(device).toBeFocused();
});

test("lobby help retains focus when a spare gamepad appears", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      connected: false,
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    (window as unknown as { sparePad: typeof state }).sparePad = state;
    Object.defineProperty(navigator, "getGamepads", {
      value: () =>
        state.connected ? [{ index: 1, buttons: state.buttons }] : [],
    });
  });
  await page.goto("/");
  const help = page.getByText("How to play", { exact: true });
  await help.focus();
  await page.evaluate(() => {
    (
      window as unknown as { sparePad: { connected: boolean } }
    ).sparePad.connected = true;
  });
  await expect(
    page.locator('[data-player="1"] [data-device] option[value="gamepad:1"]'),
  ).toHaveCount(1);
  await expect(help).toBeFocused();
});

test("blocked Web Audio does not prevent a practice game", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "AudioContext", {
      value: class {
        constructor() {
          throw new Error("audio blocked");
        }
      },
    });
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  const seat = page.locator('[data-player="1"]');
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await seat.getByRole("button", { name: "Ready" }).click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-frame] canvas")).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("quick mute on the bottom rail persists and restores rolling audio after a muted start", async ({
  page,
}) => {
  await page.addInitScript(() => {
    // The match starts muted, as persisted by the settings or a prior game.
    window.localStorage.setItem(
      "quadricochet.preferences.v1",
      JSON.stringify({
        version: 1,
        master: 0.8,
        music: 0.5,
        mechanical: 0.8,
        muted: true,
        reducedEffects: false,
        vibration: false,
        quality: "medium",
        keys: {
          1: { left: "KeyQ", right: "KeyW", launch: "KeyE" },
          2: { left: "KeyU", right: "KeyI", launch: "KeyO" },
          3: { left: "KeyJ", right: "KeyK", launch: "KeyL" },
          4: { left: "KeyA", right: "KeyS", launch: "KeyD" },
        },
        gamepads: {
          1: { left: [4, 6], right: [5, 7], launch: [0] },
          2: { left: [4, 6], right: [5, 7], launch: [0] },
          3: { left: [4, 6], right: [5, 7], launch: [0] },
          4: { left: [4, 6], right: [5, 7], launch: [0] },
        },
      }),
    );
    // Rolling loops are the only looping voices, so record their starts.
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const state = window as unknown as { startedSoundLoops?: boolean[] };
      (state.startedSoundLoops ??= []).push(this.loop);
      return start.apply(this, args);
    };
  });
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
  const mute = page.locator("[data-hud-bottom] .game-actions [data-mute]");
  await expect(mute).toBeVisible();
  // The label stays "Mute"; the pressed state shows the match started muted.
  await expect(mute).toHaveText("Mute");
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
  const rollingLoops = () =>
    page.evaluate(
      () =>
        (
          (window as unknown as { startedSoundLoops?: boolean[] })
            .startedSoundLoops ?? []
        ).filter(Boolean).length,
    );
  // Launching while muted starts no voice at all, rolling included.
  await page.keyboard.down("e");
  await page.waitForTimeout(500);
  await page.keyboard.up("e");
  await page.waitForTimeout(2500);
  expect(await rollingLoops()).toBe(0);
  // Unmute from the rail; the pressed and persisted state follow.
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            JSON.parse(
              window.localStorage.getItem("quadricochet.preferences.v1") ??
                "{}",
            ) as { muted?: boolean }
          ).muted,
      ),
    )
    .toBe(false);
  // A rolling ball now starts its looping voice.
  for (
    let attempt = 0;
    attempt < 8 && (await rollingLoops()) === 0;
    attempt++
  ) {
    await page.keyboard.down("e");
    await page.waitForTimeout(400);
    await page.keyboard.up("e");
    await page.waitForTimeout(1500);
  }
  expect(await rollingLoops()).toBeGreaterThan(0);
  // KeyM toggles back without colliding with the seat keys.
  await page.keyboard.press("m");
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            JSON.parse(
              window.localStorage.getItem("quadricochet.preferences.v1") ??
                "{}",
            ) as { muted?: boolean }
          ).muted,
      ),
    )
    .toBe(true);
});

test("resizing and fullscreen preserve the 16:9 playfield", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 800 });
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
  const frame = page.locator("[data-frame]");
  const ratio = async () => {
    const box = await frame.boundingBox();
    if (!box) throw new Error("Missing game frame");
    return box.width / box.height;
  };
  const backingMatchesFrame = async () =>
    frame.evaluate((element) => {
      const canvas = element.querySelector("canvas")!;
      return Math.abs(
        canvas.width -
          element.getBoundingClientRect().width *
            Math.min(devicePixelRatio, 1.5),
      );
    });
  expect(await ratio()).toBeCloseTo(16 / 9, 2);
  await page.setViewportSize({ width: 950, height: 760 });
  await expect.poll(backingMatchesFrame).toBeLessThan(2);
  await page.getByRole("button", { name: "Enter fullscreen" }).click();
  await expect
    .poll(async () => page.evaluate(() => !!document.fullscreenElement))
    .toBe(true);
  expect(await ratio()).toBeCloseTo(16 / 9, 2);
  await expect.poll(backingMatchesFrame).toBeLessThan(2);
  await expect(
    page.getByRole("button", { name: "Exit fullscreen" }),
  ).toBeVisible();
  await page.evaluate(() => document.exitFullscreen());
  const fullscreen = page.getByRole("button", { name: "Enter fullscreen" });
  await expect(fullscreen).toBeVisible();
  await page.locator(".game-shell").evaluate((shell) => {
    Object.defineProperty(shell, "requestFullscreen", {
      configurable: true,
      value: () => Promise.reject(new Error("Fullscreen denied")),
    });
  });
  await fullscreen.click();
  await expect(page.locator("[data-fullscreen-status]")).toContainText(
    "Fullscreen is unavailable",
  );
  await expect(fullscreen).toBeVisible();
});

test("an older fullscreen rejection cannot overwrite a later success", async ({
  page,
}) => {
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
  await page.locator(".game-shell").evaluate((shell) => {
    let calls = 0;
    Object.defineProperty(shell, "requestFullscreen", {
      configurable: true,
      value: () => {
        if (++calls === 1)
          return new Promise<void>((_resolve, reject) => {
            (
              window as unknown as { rejectOldFullscreen: () => void }
            ).rejectOldFullscreen = () =>
              reject(new Error("old request denied"));
          });
        Object.defineProperty(document, "fullscreenElement", {
          configurable: true,
          value: shell,
        });
        document.dispatchEvent(new Event("fullscreenchange"));
        return Promise.resolve();
      },
    });
  });
  await page.getByRole("button", { name: "Enter fullscreen" }).click();
  await page.getByRole("button", { name: "Enter fullscreen" }).click();
  await expect(
    page.getByRole("button", { name: "Exit fullscreen" }),
  ).toBeVisible();
  await page.evaluate(() =>
    (
      window as unknown as { rejectOldFullscreen: () => void }
    ).rejectOldFullscreen(),
  );
  await expect(page.locator("[data-fullscreen-status]")).toBeHidden();
});

test("four-seat match reaches results and requires rematch readiness", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  const keys = [
    ["q", "w", "e"],
    ["u", "i", "o"],
    ["j", "k", "l"],
    ["a", "s", "d"],
  ];
  for (let seat = 1; seat <= 4; seat++) {
    for (const key of keys[seat - 1]) await page.keyboard.press(key);
    await page
      .locator(`[data-player="${seat}"]`)
      .getByRole("button", { name: "Ready" })
      .click();
  }
  await page.getByRole("button", { name: "Start four-player match" }).click();
  const result = await advanceFullMatch(page, "KeyE");
  expect(result).toEqual({ tick: 43200, phase: "results" });
  await expect(
    page.getByRole("heading", { name: "Match complete" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Ready player 1" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Player 1 ready ✓" }),
  ).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.keyboard.press("e");
  await expect(
    page.getByRole("button", { name: "Player 1 ready ✓" }),
  ).toBeVisible();
  for (let seat = 2; seat <= 3; seat++) {
    await page.getByRole("button", { name: `Ready player ${seat}` }).focus();
    await page.keyboard.press("Enter");
  }
  await page.waitForTimeout(200);
  await expect(
    page.getByRole("heading", { name: "Match complete" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ready player 4" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-overlay]")).toContainText(/^[123]$/);
  await expect
    .poll(
      () => page.evaluate(() => window.__quadricochetFixture!.advance(0).phase),
      { timeout: 10000 },
    )
    .toBe("running");
});

test("a scored feature floats its points in the scorer's color", async ({
  page,
}) => {
  await page.goto("/");
  const ready = page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" });
  await expect(ready).toBeVisible();
  for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
    for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await ready.click();
  await page.getByRole("button", { name: "Start practice" }).click();
  // The opening launch knocks down one of the seat's own drop targets within
  // a second. Step it with the fixture so slow software rendering cannot
  // pause the game first, and read the short-lived pops in one evaluation.
  await advanceAfterCountdown(page, 240);
  const pops = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".score-pop")].map((pop) => ({
      text: pop.textContent,
      seat: pop.dataset.seatColor,
      hidden: pop.getAttribute("aria-hidden"),
    })),
  );
  // Today the launch scores a drop target (+250); any gain will do, so the
  // test survives changes to what the opening shot hits first.
  expect(
    pops.some(
      (pop) =>
        /^\+\d+/.test(pop.text ?? "") &&
        pop.seat === "1" &&
        pop.hidden === "true",
    ),
  ).toBe(true);
  await expect(page.locator(".score-pop")).toHaveCount(0, { timeout: 5000 });
});

test("a paused match resumes only after every seat readies with its control", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto("/");
  const keys = [
    ["q", "w", "e"],
    ["u", "i", "o"],
    ["j", "k", "l"],
    ["a", "s", "d"],
  ];
  for (let seat = 1; seat <= 4; seat++) {
    const ready = page
      .locator(`[data-player="${seat}"]`)
      .getByRole("button", { name: "Ready" });
    await expect(ready).toBeVisible();
    // A press right after load can be missed; repeat the test sequence.
    for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
      for (const key of keys[seat - 1]) await page.keyboard.press(key);
    await ready.click();
  }
  await page.getByRole("button", { name: "Start four-player match" }).click();
  await expect
    .poll(
      () => page.evaluate(() => window.__quadricochetFixture!.advance(0).phase),
      { timeout: 10000 },
    )
    .toBe("running");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  for (const key of ["e", "o", "l"]) await page.keyboard.press(key);
  await page.waitForTimeout(200);
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ready ✓" })).toHaveCount(3);
  await page.keyboard.press("d");
  await expect(page.locator("[data-overlay]")).toContainText(/^[123]$/);
  await expect
    .poll(
      () => page.evaluate(() => window.__quadricochetFixture!.advance(0).phase),
      { timeout: 10000 },
    )
    .toBe("running");
});

test("practice refuses a computer in the practice seat", async ({ page }) => {
  await page.goto("/");
  await page
    .locator('[data-player="1"] [data-device]')
    .selectOption("computer:hard");
  for (const name of ["Quick practice", "Start practice"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.locator("[data-status]")).toHaveText(
      "Practice needs a person in player 1's seat.",
    );
  }
  await expect(
    page.getByRole("button", { name: "Start four-player match" }),
  ).toBeVisible();
});

test("computer players take seats and leave pause and rematch to the people", async ({
  page,
}) => {
  // Advancing a whole match takes most of a minute on hosted CI runners.
  test.setTimeout(180000);
  await page.goto("/");
  const ready = page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" });
  await expect(ready).toBeVisible();
  for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
    for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await ready.click();
  await page
    .getByRole("button", { name: "Computer takes unready seats" })
    .click();
  for (const seat of [2, 3, 4]) {
    const section = page.locator(`[data-player="${seat}"]`);
    await expect(section.locator("[data-device]")).toHaveValue(
      "computer:normal",
    );
    await expect(
      section.getByRole("button", { name: "Ready ✓" }),
    ).toBeDisabled();
  }
  // A computer-only table cannot start: someone must be able to resume it.
  await page
    .locator('[data-player="1"] [data-device]')
    .selectOption("computer:easy");
  await expect(
    page.getByRole("button", { name: "Start four-player match" }),
  ).toBeDisabled();
  await expect(page.locator("[data-status]")).toHaveText(
    "At least one seat needs a person.",
  );
  await page
    .locator('[data-player="1"] [data-device]')
    .selectOption("keyboard:1");
  for (let attempt = 0; attempt < 3 && !(await ready.isEnabled()); attempt++)
    for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await ready.click();
  await page.getByRole("button", { name: "Start four-player match" }).click();
  const phase = () =>
    page.evaluate(() => window.__quadricochetFixture!.advance(0).phase);
  await expect.poll(phase, { timeout: 10000 }).toBe("running");
  // Pause waits only for the person; computer seats show as ready.
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await expect(page.locator("[data-computer]")).toHaveCount(3);
  await expect(page.locator("[data-overlay]")).toContainText(
    "Player 2 · Computer (Normal)",
  );
  await page.keyboard.press("e");
  await expect(page.locator("[data-overlay]")).toContainText(/^[123]$/);
  await expect.poll(phase, { timeout: 10000 }).toBe("running");
  // At results, the person's launch alone starts the rematch.
  await page.evaluate(() => window.__quadricochetFixture!.advance(43200));
  await expect(
    page.getByRole("heading", { name: "Match complete" }),
  ).toBeVisible({ timeout: 30000 });
  await expect(page.locator("[data-computer]")).toHaveCount(3);
  await page.keyboard.press("e");
  await expect(
    page.getByRole("heading", { name: "Match complete" }),
  ).toBeHidden({ timeout: 10000 });
});

test("abandoning a competitive match returns to the lobby without a winner", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  const keys = [
    ["q", "w", "e"],
    ["u", "i", "o"],
    ["j", "k", "l"],
    ["a", "s", "d"],
  ];
  for (let seat = 1; seat <= 4; seat++) {
    for (const key of keys[seat - 1]) await page.keyboard.press(key);
    await page
      .locator(`[data-player="${seat}"]`)
      .getByRole("button", { name: "Ready" })
      .click();
  }
  await page.getByRole("button", { name: "Start four-player match" }).click();
  await page.getByRole("button", { name: "Abandon match" }).click();
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "Previous match abandoned" }),
  ).toContainText("no winner");
  await expect(
    page.getByRole("heading", { name: "Match complete" }),
  ).toHaveCount(0);
});

test("a missing competitive controller enables abandonment after thirty seconds", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      connected: true,
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    (window as unknown as { testPad: typeof state }).testPad = state;
    Object.defineProperty(navigator, "getGamepads", {
      value: () =>
        state.connected ? [{ index: 0, buttons: state.buttons }] : [],
    });
  });
  await page.goto("/");
  const first = page.locator('[data-player="1"]');
  await first.locator("[data-device]").selectOption("gamepad:0");
  for (const index of [4, 5, 0]) {
    await page.evaluate((i) => {
      const b = (
        window as unknown as {
          testPad: { buttons: { pressed: boolean; value: number }[] };
        }
      ).testPad.buttons[i];
      b.pressed = true;
      b.value = 1;
    }, index);
    await expect(
      first.locator(
        `[data-check="${index === 4 ? "left" : index === 5 ? "right" : "launch"}"]`,
      ),
    ).toHaveClass(/active/);
    await page.evaluate((i) => {
      const b = (
        window as unknown as {
          testPad: { buttons: { pressed: boolean; value: number }[] };
        }
      ).testPad.buttons[i];
      b.pressed = false;
      b.value = 0;
    }, index);
    await expect(
      first.locator(
        `[data-check="${index === 4 ? "left" : index === 5 ? "right" : "launch"}"]`,
      ),
    ).not.toHaveClass(/active/);
  }
  await first.getByRole("button", { name: "Ready" }).click();
  for (const [seat, keys] of [
    [2, ["u", "i", "o"]],
    [3, ["j", "k", "l"]],
    [4, ["a", "s", "d"]],
  ] as const) {
    for (const key of keys) await page.keyboard.press(key);
    await page
      .locator(`[data-player="${seat}"]`)
      .getByRole("button", { name: "Ready" })
      .click();
  }
  await page.getByRole("button", { name: "Start four-player match" }).click();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.evaluate(() => {
    (
      window as unknown as { testPad: { connected: boolean } }
    ).testPad.connected = false;
    const event = new Event("gamepaddisconnected");
    Object.defineProperty(event, "gamepad", { value: { index: 0 } });
    window.dispatchEvent(event);
  });
  const abandon = page.getByRole("button", { name: "Abandon match" });
  await expect(abandon).toBeDisabled();
  await page.evaluate(() =>
    window.__quadricochetFixture!.setMissingElapsed(29000),
  );
  await expect(abandon).toBeDisabled();
  await page.evaluate(() =>
    window.__quadricochetFixture!.setMissingElapsed(30100),
  );
  await expect(abandon).toBeEnabled();
  await page.evaluate(() => {
    (
      window as unknown as { testPad: { connected: boolean } }
    ).testPad.connected = true;
  });
  const device = page.locator('[data-pause-player="1"] select');
  await expect(device.locator('option[value="gamepad:0"]')).toHaveCount(1);
  await page.keyboard.down("u");
  await device.selectOption("gamepad:0");
  for (let seat = 1; seat <= 4; seat++)
    await page.getByRole("button", { name: `Ready player ${seat}` }).click();
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          window
            .__quadricochetFixture!.appliedCommands()
            .some(
              (command) =>
                command.player === 2 &&
                command.action === "left" &&
                command.pressed,
            ),
        ),
      { timeout: 10000 },
    )
    .toBe(true);
  await page.evaluate(() => {
    (
      window as unknown as { testPad: { connected: boolean } }
    ).testPad.connected = false;
    const event = new Event("gamepaddisconnected");
    Object.defineProperty(event, "gamepad", { value: { index: 0 } });
    window.dispatchEvent(event);
  });
  await expect(abandon).toBeEnabled();
  await page.keyboard.up("u");
  await abandon.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Previous match abandoned" }),
  ).toContainText("no winner");
});

test("lobby diagrams show both flippers for each held side", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator('[data-player="1"]')).toBeVisible();
  // Seat accents come from the shared --p1..--p4 palette.
  await expect(page.locator('[data-player="2"] legend')).toHaveCSS(
    "border-bottom-color",
    "rgb(73, 200, 220)",
  );
  for (const [player, keys, launcherSide, launcherX] of [
    [1, ["q", "w", "e"], "right", 116],
    [2, ["u", "i", "o"], "left", 4],
    [3, ["j", "k", "l"], "right", 116],
    [4, ["a", "s", "d"], "left", 4],
  ] as const) {
    const seat = page.locator(`[data-player="${player}"]`);
    const diagram = seat.locator(".control-diagram");
    await expect(diagram).toHaveAttribute("role", "img");
    await expect(diagram).toHaveAttribute(
      "aria-label",
      new RegExp(`launcher is on your ${launcherSide}`),
    );
    await expect(seat.locator('[data-diagram="launch"]')).toHaveAttribute(
      "d",
      `M ${launcherX} 56 V 34`,
    );
    await expect(seat.locator(".control-left-upper")).toHaveAttribute(
      "d",
      "M 12 22 L 41 16",
    );
    for (const [key, action, count] of [
      [keys[0], "left", 2],
      [keys[1], "right", 2],
      [keys[2], "launch", 1],
    ] as const) {
      await page.keyboard.down(key);
      await expect(
        seat.locator(`[data-diagram="${action}"].active`),
      ).toHaveCount(count);
      await page.keyboard.up(key);
      await expect(
        seat.locator(`[data-diagram="${action}"].active`),
      ).toHaveCount(0);
    }
  }
});

test("simultaneous flipper check shows every held control and clears releases", async ({
  page,
}) => {
  await page.goto("/");
  const status = page.locator("[data-rollover]");
  await expect(status).toContainText("0 of 8");
  const keys = ["q", "w", "u", "i", "j", "k", "a", "s"];
  for (const key of keys) await page.keyboard.down(key);
  await expect(status).toContainText("8 of 8");
  await expect(status).toContainText("P4 right");
  await page.keyboard.up("s");
  await expect(status).toContainText("7 of 8");
  for (const key of keys.slice(0, -1)) await page.keyboard.up(key);
  await expect(status).toContainText("0 of 8");
});

test("WebGL 2 failure explains the problem and returns to the lobby", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...args: unknown[]
    ) {
      if (type === "webgl2") return null;
      return Reflect.apply(original, this, [type, ...args]);
    } as typeof original;
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  const seat = page.locator('[data-player="1"]');
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await seat.getByRole("button", { name: "Ready" }).click();
  await page.getByRole("button", { name: "Start practice" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/WebGL 2 is unavailable/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Return to lobby" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Return to lobby" }).click();
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
});

test("a failed practice reset offers a return to the lobby", async ({
  page,
}) => {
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
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...args: unknown[]
    ) {
      return type === "webgl2"
        ? null
        : Reflect.apply(original, this, [type, ...args]);
    } as typeof original;
  });
  await page.getByRole("button", { name: "Reset practice" }).click();
  await expect(page.getByText(/WebGL 2 is unavailable/)).toBeVisible();
  await page.getByRole("button", { name: "Return to lobby" }).click();
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
});

test("gamepad mappings persist and the lobby tests the remapped button", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = {
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    (window as unknown as { testPad: typeof state }).testPad = state;
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [{ index: 0, buttons: state.buttons }],
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Gamepads" }).click();
  await page
    .getByLabel("Player 1 left primary", { exact: true })
    .selectOption("2");
  await expect(
    page
      .getByLabel("Player 1 left primary", { exact: true })
      .locator('option[value="9"]'),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Back to lobby" }).click();
  const seat = page.locator('[data-player="1"]');
  await expect(
    seat.locator('[data-device] option[value="gamepad:0"]'),
  ).toHaveCount(1);
  await seat.locator("[data-device]").selectOption("gamepad:0");
  await page.evaluate(() => {
    const state = window as unknown as { announcements: number };
    state.announcements = 0;
    new MutationObserver(() => state.announcements++).observe(
      document.querySelector("[data-rollover]")!,
      { childList: true, characterData: true, subtree: true },
    );
  });
  await page.waitForTimeout(150);
  expect(
    await page.evaluate(
      () => (window as unknown as { announcements: number }).announcements,
    ),
  ).toBe(0);
  await page.evaluate(() => {
    const b = (
      window as unknown as {
        testPad: { buttons: { pressed: boolean; value: number }[] };
      }
    ).testPad.buttons[2];
    b.pressed = true;
    b.value = 1;
  });
  await expect(seat.locator('[data-check="left"]')).toHaveClass(/active/);
  await expect(seat.locator('[data-diagram="left"].active')).toHaveCount(2);
  await page.evaluate(() => {
    const b = (
      window as unknown as {
        testPad: { buttons: { pressed: boolean; value: number }[] };
      }
    ).testPad.buttons[2];
    b.pressed = false;
    b.value = 0;
  });
  await expect(seat.locator('[data-check="left"]')).not.toHaveClass(/active/);
  await expect(seat.locator('[data-diagram="left"].active')).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Gamepads" }).click();
  await expect(
    page.getByLabel("Player 1 left primary", { exact: true }),
  ).toHaveValue("2");
});

test("a controller disconnected at results can be reassigned before rematch", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.addInitScript(() => {
    const state = {
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    (window as unknown as { testPad: typeof state }).testPad = state;
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [{ index: 0, buttons: state.buttons }],
    });
  });
  await page.goto("/");
  const first = page.locator('[data-player="1"]');
  await expect(
    first.locator('[data-device] option[value="gamepad:0"]'),
  ).toHaveCount(1);
  await first.locator("[data-device]").selectOption("gamepad:0");
  for (const [index, action] of [
    [4, "left"],
    [5, "right"],
    [0, "launch"],
  ] as const) {
    await page.evaluate((i) => {
      const b = (
        window as unknown as {
          testPad: { buttons: { pressed: boolean; value: number }[] };
        }
      ).testPad.buttons[i];
      b.pressed = true;
      b.value = 1;
    }, index);
    await expect(first.locator(`[data-check="${action}"]`)).toHaveClass(
      /tested/,
    );
    await page.evaluate((i) => {
      const b = (
        window as unknown as {
          testPad: { buttons: { pressed: boolean; value: number }[] };
        }
      ).testPad.buttons[i];
      b.pressed = false;
      b.value = 0;
    }, index);
  }
  await first.getByRole("button", { name: "Ready" }).click();
  for (const [seat, keys] of [
    [2, ["u", "i", "o"]],
    [3, ["j", "k", "l"]],
    [4, ["a", "s", "d"]],
  ] as const) {
    for (const key of keys) await page.keyboard.press(key);
    await page
      .locator(`[data-player="${seat}"]`)
      .getByRole("button", { name: "Ready" })
      .click();
  }
  await page.getByRole("button", { name: "Start four-player match" }).click();
  const result = await advanceFullMatch(page);
  expect(result).toEqual({ tick: 43200, phase: "results" });
  await expect(
    page.getByRole("heading", { name: "Match complete" }),
  ).toBeVisible();
  await expect(page.locator(".result-verdict")).toContainText(
    /The rematch opens with Player [1-4]\./,
  );
  await expect(page.locator(".results-panel li")).toHaveCount(4);
  await expect(page.locator(".results-panel li").first()).toHaveClass(
    /\bwinner\b/,
  );
  // Abandoning is no longer offered once the match is over.
  await expect(
    page.getByRole("button", { name: "Abandon match" }),
  ).toBeHidden();
  const ranking = await page.locator(".results-panel ol").textContent();
  await page.evaluate(() => {
    const event = new Event("gamepaddisconnected");
    Object.defineProperty(event, "gamepad", { value: { index: 0 } });
    window.dispatchEvent(event);
  });
  const select = page.locator('[data-result-player="1"] select');
  await expect(select).toHaveValue("");
  await expect(select.locator('option[value="gamepad:0"]')).toHaveCount(1);
  await select.selectOption("gamepad:0");
  await expect(page.locator('[data-result-player="1"] select')).toBeFocused();
  expect(await page.locator(".results-panel ol").textContent()).toBe(ranking);
  for (let seat = 1; seat <= 3; seat++)
    await page.getByRole("button", { name: `Ready player ${seat}` }).click();
  // A disconnect in the same task as the last ready must cancel the
  // queued rematch instead of starting it with a missing controller.
  await page.evaluate(() => {
    document
      .querySelector<HTMLButtonElement>('[data-result-player="4"] button')!
      .click();
    const event = new Event("gamepaddisconnected");
    Object.defineProperty(event, "gamepad", { value: { index: 0 } });
    window.dispatchEvent(event);
  });
  await page.waitForTimeout(200);
  await expect(
    page.getByRole("heading", { name: "Match complete" }),
  ).toBeVisible();
  await expect(select).toHaveValue("");
  await select.selectOption("gamepad:0");
  for (let seat = 1; seat <= 4; seat++)
    await page.getByRole("button", { name: `Ready player ${seat}` }).click();
  await expect(page.locator("[data-overlay]")).toContainText(/^[123]$/);
});

test("a presentation failure after the final tick keeps the results and rematch controls", async ({
  page,
}) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const pending = new Set<number>();
    Object.assign(window, { recoveryFrames: pending });
    window.requestAnimationFrame = (callback) => {
      const id = request((time) => {
        pending.delete(id);
        callback(time);
      });
      pending.add(id);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      pending.delete(id);
      cancel(id);
    };
  });
  await page.goto("/");
  await expect(page.locator('[data-player="1"] [data-device]')).toBeVisible();
  const keys = [
    ["q", "w", "e"],
    ["u", "i", "o"],
    ["j", "k", "l"],
    ["a", "s", "d"],
  ];
  for (let seat = 1; seat <= 4; seat++) {
    for (const key of keys[seat - 1]) await page.keyboard.press(key);
    await page
      .locator(`[data-player="${seat}"]`)
      .getByRole("button", { name: "Ready" })
      .click();
  }
  await page.getByRole("button", { name: "Start four-player match" }).click();
  expect(await advanceFullMatch(page)).toEqual({
    tick: 43200,
    phase: "results",
  });
  await expect(
    page.getByRole("heading", { name: "Match complete" }),
  ).toBeVisible();
  const ranking = await page.locator(".results-panel ol li").allTextContents();
  await page.evaluate(() => {
    const frame = document.querySelector<HTMLElement>("[data-frame]")!;
    frame.getBoundingClientRect = () => {
      throw new Error("simulated presentation failure");
    };
    window.dispatchEvent(new Event("resize"));
    Reflect.deleteProperty(frame, "getBoundingClientRect");
  });
  await expect(page.locator(".game-note")).toContainText(
    "Final results are preserved.",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { recoveryFrames: Set<number> }).recoveryFrames
            .size,
      ),
    )
    .toBe(1);
  await expect(
    page.getByRole("heading", { name: "Match complete" }),
  ).toBeVisible();
  await expect(page.locator(".results-panel ol li")).toHaveText(ranking);
  await page.evaluate(() => {
    const pad = {
      index: 0,
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    Object.assign(window, { recoveryPad: pad });
    Object.defineProperty(navigator, "getGamepads", {
      configurable: true,
      value: () => [pad],
    });
  });
  const device = page.locator('[data-result-player="1"] select');
  await expect(device.locator('option[value="gamepad:0"]')).toHaveCount(1);
  await device.selectOption("gamepad:0");
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    const pad = (
      window as unknown as {
        recoveryPad: { buttons: { pressed: boolean; value: number }[] };
      }
    ).recoveryPad;
    pad.buttons[0] = { pressed: true, value: 1 };
  });
  await expect(
    page.getByRole("button", { name: "Player 1 ready ✓" }),
  ).toBeVisible();
  await page.evaluate(() => {
    const pad = (
      window as unknown as {
        recoveryPad: { buttons: { pressed: boolean; value: number }[] };
      }
    ).recoveryPad;
    Object.defineProperty(pad.buttons[9], "pressed", {
      get: () => {
        throw new Error("simulated controller failure");
      },
    });
  });
  await expect(page.locator(".game-note")).toContainText(
    "Controller polling stopped:",
  );
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { recoveryFrames: Set<number> }).recoveryFrames
          .size,
    ),
  ).toBe(0);
  await expect(page.locator('[data-result-player="1"] select')).toHaveValue("");
  await page
    .locator('[data-result-player="1"] select')
    .selectOption("keyboard:1");
  for (let seat = 1; seat <= 3; seat++)
    await page.getByRole("button", { name: `Ready player ${seat}` }).click();
  await expect(
    page.getByRole("button", { name: "Ready player 4" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Return to lobby" }).click();
  await expect(
    page.getByRole("heading", { name: "Quadricochet" }),
  ).toBeVisible();
  await page.waitForTimeout(100);
  expect(errors).toEqual([]);
});

test("holding a seat's launch key shows its power meter and grows the fill", async ({
  page,
}) => {
  await page.goto("/");
  // Four practice balls so a drain-return reaches the launcher quickly.
  await page.locator("[data-balls]").selectOption("4");
  for (const key of ["q", "w", "e"]) await page.keyboard.press(key);
  await page
    .locator('[data-player="1"]')
    .getByRole("button", { name: "Ready" })
    .click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
  await expect(page.locator(".launch-meter")).toHaveCount(4);
  // No flash of empty meters at load: every tube starts hidden, carries its
  // seat color, and places its minimum-launch tick from MIN_COMPRESSION.
  const initial = await page.evaluate(() => ({
    hidden: [...document.querySelectorAll<HTMLElement>(".launch-meter")].map(
      (meter) => meter.hidden,
    ),
    seats: [...document.querySelectorAll<HTMLElement>(".launch-meter")].map(
      (meter) => meter.dataset.seatColor,
    ),
    ticks: [
      ...document.querySelectorAll<HTMLElement>(".launch-meter .tick"),
    ].map((tick) => Number.parseFloat(tick.style.bottom)),
  }));
  expect(initial.hidden).toEqual([true, true, true, true]);
  expect(initial.seats).toEqual(["1", "2", "3", "4"]);
  for (const tick of initial.ticks)
    expect(Math.abs(tick - MIN_COMPRESSION * 100)).toBeLessThan(1e-9);

  await page.keyboard.down("e");
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          window
            .__quadricochetFixture!.appliedCommands()
            .some(
              (command) =>
                command.player === 1 &&
                command.action === "launch" &&
                command.pressed,
            ),
        ),
      { timeout: 10000 },
    )
    .toBe(true);
  // Fast-forward the simulation until seat 1 is charging its launcher, then
  // sample the fill height across one contiguous visible charge cycle.
  const samples = await page.evaluate(() => {
    const fixture = window.__quadricochetFixture!;
    const meter = document.querySelector<HTMLElement>(".launch-meter.m1")!;
    const fill = meter.querySelector<HTMLElement>(".fill")!;
    const heights: number[] = [];
    for (let i = 0; i < 720 && heights.length < 6; i++) {
      fixture.advance(60);
      if (!meter.hidden) heights.push(Number.parseFloat(fill.style.height));
      else if (heights.length > 0) break;
    }
    return {
      heights,
      hidden: meter.hidden,
      others: [
        ...document.querySelectorAll<HTMLElement>(".launch-meter:not(.m1)"),
      ].map((other) => other.hidden),
    };
  });
  expect(samples.heights.length).toBeGreaterThanOrEqual(3);
  for (const height of samples.heights)
    expect(height).toBeGreaterThanOrEqual(MIN_COMPRESSION * 100 - 1e-9);
  expect(samples.heights.at(-1)).toBeGreaterThan(samples.heights[0]);
  expect(samples.others).toEqual([true, true, true]);

  await page.keyboard.up("e");
  await expect
    .poll(
      () =>
        page.evaluate(
          () => document.querySelector<HTMLElement>(".launch-meter.m1")!.hidden,
        ),
      { timeout: 10000 },
    )
    .toBe(true);
});

test("a touch seat plays with on-screen buttons beside the table", async ({
  page,
}) => {
  await page.goto("/");
  const seat = page.locator('[data-player="1"]');
  await seat.locator("[data-device]").selectOption("touch");
  // Nothing to press in the lobby: Ready is the person's confirmation.
  await seat.getByRole("button", { name: "Ready", exact: true }).click();
  await page.getByRole("button", { name: "Start practice" }).click();
  await expect(page.locator("[data-overlay]")).toBeEmpty({ timeout: 10000 });
  await expect(page.locator(".game-shell")).toHaveClass(/has-touch/);
  const pads = page.locator(".touch-pad[data-touch-layout='handheld']");
  await expect(pads).toHaveCount(2);
  await expect(pads.first().locator(".touch-button")).toHaveText(["◀ Left"]);
  await expect(pads.last().locator(".touch-button")).toHaveText([
    "Right ▶",
    "Launch",
  ]);

  // The latest applied state of one of seat 1's actions.
  const latest = (action: string) =>
    page.evaluate(
      (wanted) =>
        window
          .__quadricochetFixture!.appliedCommands()
          .filter((c) => c.player === 1 && c.action === wanted)
          .at(-1)?.pressed ?? false,
      action,
    );
  const right = page.getByRole("button", { name: "Player 1 right flipper" });
  const box = (await right.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(right).toHaveClass(/active/);
  await expect.poll(() => latest("right"), { timeout: 10000 }).toBe(true);
  await page.mouse.up();
  await expect(right).not.toHaveClass(/active/);
  await expect.poll(() => latest("right"), { timeout: 10000 }).toBe(false);

  // The on-screen launch acknowledges a pause, like a launch key.
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  const launch = page.getByRole("button", { name: "Player 1 launch" });
  const launchBox = (await launch.boundingBox())!;
  await page.mouse.move(
    launchBox.x + launchBox.width / 2,
    launchBox.y + launchBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator("[data-overlay]")).toContainText(/^[123]$/);
});

test("several touch seats each get a cluster on their own side", async ({
  page,
}) => {
  await page.goto("/");
  for (const player of [1, 3]) {
    const seat = page.locator(`[data-player="${player}"]`);
    await seat.locator("[data-device]").selectOption("touch");
    await seat.getByRole("button", { name: "Ready", exact: true }).click();
  }
  await page
    .getByRole("button", { name: "Computer takes unready seats" })
    .click();
  await page.getByRole("button", { name: "Start four-player match" }).click();
  await expect(
    page.locator(".touch-pad[data-touch-column='left'] .touch-cluster"),
  ).toHaveAttribute("data-seat-color", "1");
  await expect(
    page.locator(".touch-pad[data-touch-column='right'] .touch-cluster"),
  ).toHaveAttribute("data-seat-color", "3");
  await expect(page.locator(".touch-button")).toHaveCount(6);
});

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 915, height: 412 },
    hasTouch: true,
    isMobile: true,
  });

  test("one person plays on screen against computers and the table fits", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator('[data-player="1"] [data-device]')).toHaveValue(
      "touch",
    );
    for (const player of [2, 3, 4])
      await expect(
        page.locator(`[data-player="${player}"] [data-device]`),
      ).toHaveValue("computer:normal");
    await page
      .locator('[data-player="1"]')
      .getByRole("button", { name: "Ready", exact: true })
      .tap();
    await page.getByRole("button", { name: "Start four-player match" }).tap();
    await expect(page.locator(".touch-button")).toHaveCount(3);
    const fits = await page.evaluate(() => {
      const shell = document.querySelector(".game-shell")!;
      const frame = document
        .querySelector(".game-frame")!
        .getBoundingClientRect();
      return {
        scrolls: document.documentElement.scrollHeight > window.innerHeight,
        bottom: shell.getBoundingClientRect().bottom,
        frameWidth: frame.width,
      };
    });
    expect(fits.scrolls).toBe(false);
    expect(fits.bottom).toBeLessThanOrEqual(412);
    // Slim rails leave most of the height to the playfield.
    expect(fits.frameWidth).toBeGreaterThan(520);
  });
});
