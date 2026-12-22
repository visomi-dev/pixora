import { defaultServerConditions } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../../node_modules/.vite/apps/web/realtime',
  ssr: {
    resolve: { conditions: ['@pixora/source', ...defaultServerConditions] },
    noExternal: ['@pixora/shared-observability', '@pixora/shared-protocol'],
  },
  test: {
    name: 'web-realtime',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    passWithNoTests: true,
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/apps/web/realtime',
      provider: 'v8' as const,
    },
  },
}));
