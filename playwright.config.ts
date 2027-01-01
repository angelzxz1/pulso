import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4173', ...devices['Pixel 7'] },
  webServer: [
    {
      command: 'npm run build && npm run preview -- --port 4173', port: 4173, reuseExistingServer: true, timeout: 180_000,
      env: { VITE_API_URL: 'http://localhost:8787' },
    },
    // Servidor de torneos en este equipo (antes: npm install en server/).
    { command: 'npm run dev', cwd: 'server', port: 8787, reuseExistingServer: true, timeout: 60_000 },
  ],
});
