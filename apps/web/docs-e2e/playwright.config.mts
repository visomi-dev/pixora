import { fileURLToPath } from 'node:url';

import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';

import { docsBase } from '../docs/tools/markdown.mjs';

const port = 14321;
const webkitPath = process.env['PLAYWRIGHT_WEBKIT_EXECUTABLE_PATH'];
const baseURL = `http://127.0.0.1:${port}${docsBase(process.env['DOCS_BASE_PATH'])}`;

export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, { testDir: './src' }),
  use: { baseURL, trace: 'on-first-retry' },
  webServer: {
    command: `pnpm exec astro preview --ignore-lock --port ${port}`,
    cwd: fileURLToPath(new URL('../docs/', import.meta.url)),
    env: { ASTRO_TELEMETRY_DISABLED: '1' },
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
        },
      },
    },
    ...(webkitPath && !process.env['CI']
      ? [{ name: 'webkit', use: { ...devices['Desktop Safari'], launchOptions: { executablePath: webkitPath } } }]
      : []),
  ],
});
