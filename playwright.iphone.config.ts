import { defineConfig, devices } from '@playwright/test';
/** Motor de Safari con medidas de iPhone (npx playwright install webkit). */
export default defineConfig({ testDir: 'e2e', use: { baseURL: 'http://localhost:4173', ...devices['iPhone 14'] } });
