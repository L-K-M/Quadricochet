import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/browser",
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:4179",
    headless: true,
    viewport: { width: 1280, height: 720 },
    // Headless Chromium otherwise falls back to SwiftShader on macOS, whose
    // software rasterizer cannot sustain the long-match frames. Prefer the
    // native Metal backend where it is available.
    launchOptions: {
      args:
        process.platform === "darwin"
          ? ["--use-angle=metal", "--enable-gpu"]
          : [],
    },
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4179 --strictPort",
    url: "http://127.0.0.1:4179",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
