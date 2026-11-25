import { defineConfig, devices } from "@playwright/test";

const port=Number(process.env.PLAYWRIGHT_LOCAL_PORT ?? 3001);
const baseURL="http://localhost:"+port;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  use: { baseURL, trace: "retain-on-failure" },
  webServer: { command: "pnpm dev --port "+port, url: baseURL, reuseExistingServer: true, timeout: 120_000 },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
