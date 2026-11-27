import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/ui',
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: process.env.UI_TEST_BASE_URL || 'http://127.0.0.1:3012',
    headless: true, serviceWorkers: 'block',
    locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
    screenshot: 'only-on-failure', trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { channel: 'msedge', viewport: { width: 1440, height: 1050 } } },
    { name: 'phone', use: { channel: 'msedge', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'tablet', use: { channel: 'msedge', viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: 'iphone-webkit', use: { browserName: 'webkit', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
})
