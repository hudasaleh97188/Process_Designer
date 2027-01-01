import { defineConfig } from '@playwright/test'

const PORT = Number(process.env.E2E_PORT ?? 4390)
/** Runs against the built application (`npm run build` first) with its own empty data folder. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  timeout: 30_000,
  expect: { timeout: 6_000 },
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { launchOptions: { executablePath: process.env.PD_CHROMIUM }, baseURL: `http://127.0.0.1:${PORT}`, viewport: { width: 1440, height: 900 }, actionTimeout: 6_000, permissions: ['clipboard-read', 'clipboard-write'], screenshot: 'only-on-failure' },
  webServer: { command: 'node e2e/server.mjs', url: `http://127.0.0.1:${PORT}/api/state`, reuseExistingServer: false, env: { PORT: String(PORT) } },
  projects: [
    { name: 'setup', testMatch: 'setup.ts' },
    { name: 'app', testMatch: '*.spec.ts', dependencies: ['setup'], use: { storageState: 'test-results/admin.json' } },
  ],
})
