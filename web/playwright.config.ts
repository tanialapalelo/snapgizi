import { defineConfig } from '@playwright/test'

// The core-loop test runs against the whole stack started with `make qa-up`
// (recorded AI responses, no API key). E2E_BASE_URL points it elsewhere;
// E2E_CHROMIUM uses an installed browser instead of Playwright's download.
export default defineConfig({
  testDir: './e2e',
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8080',
    viewport: { width: 412, height: 915 },
    launchOptions: { executablePath: process.env.E2E_CHROMIUM || undefined },
  },
})
