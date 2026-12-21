import { workspaceRoot } from '@nx/devkit';
import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';

import { resolvePorts } from '../../../tools/development/ports.mjs';

const ports = resolvePorts();
const port = ports['gateway-e2e'];
const realtimePort = ports['realtime-e2e'];
const realtimeOrigin = `http://127.0.0.1:${realtimePort}`;
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, { testDir: './src' }),
  use: { baseURL: origin, trace: 'on-first-retry' },
  webServer: [
    {
      command: 'node dist/apps/web/gateway/main.js',
      cwd: workspaceRoot,
      env: { HOST: '127.0.0.1', PORT: String(port), NODE_ENV: 'test', REALTIME_ORIGIN: realtimeOrigin },
      url: `${origin}/healthz`,
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    },
    {
      command: 'node dist/apps/web/realtime/main.js',
      cwd: workspaceRoot,
      env: { HOST: '127.0.0.1', PORT: String(realtimePort), NODE_ENV: 'test' },
      url: `${realtimeOrigin}/healthz`,
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    },
  ],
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
  ],
});
