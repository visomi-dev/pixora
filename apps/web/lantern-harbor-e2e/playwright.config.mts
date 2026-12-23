import { fileURLToPath } from 'node:url';

import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';

import { webkitProjects } from '../../../tools/development/playwright-webkit.mjs';

const port = 15173;
const origin = `http://127.0.0.1:${port}`;
const baseURL = new URL(process.env['LANTERN_HARBOR_BASE_PATH'] ?? '/play/', origin).href;

export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, { testDir: './src' }),
  use: { baseURL, trace: 'on-first-retry' },
  webServer: {
    command: `pnpm exec vite preview --port ${port} --strictPort`,
    cwd: fileURLToPath(new URL('../lantern-harbor/', import.meta.url)),
    url: baseURL,
    reuseExistingServer: false,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          executablePath: process.env['PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'] ?? '/usr/bin/chromium',
          args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
        },
      },
    },
    ...webkitProjects(),
  ],
});
