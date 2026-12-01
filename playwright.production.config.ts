import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/production",
  timeout: 120000,
  // Keep software-rendered functional smoke tests from competing for the GPU.
  // Performance is measured separately under the release benchmark workload.
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:4181",
    headless: true,
    viewport: { width: 1280, height: 720 },
  },
  webServer: {
    command: "npm run preview -- --port 4181 --strictPort",
    url: "http://127.0.0.1:4181",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
