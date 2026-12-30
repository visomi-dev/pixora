import { fileURLToPath } from 'node:url';

import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';

import { webkitProjects } from '../../../tools/development/playwright-webkit.mjs';

const port = 15174;
const baseURL = `http://127.0.0.1:${port}/lantern-harbor/`;

export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, { testDir: './src' }),
  use: { baseURL, trace: 'on-first-retry' },
  webServer: {
    command: `python3 -m http.server ${port} --bind 127.0.0.1 --directory dist/apps/native`,
    cwd: fileURLToPath(new URL('../../../', import.meta.url)),
    url: baseURL,
    reuseExistingServer: false,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          executablePath: process.env['PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'],
          chromiumSandbox: false,
          args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
        },
      },
    },
    ...webkitProjects(),
  ],
});
