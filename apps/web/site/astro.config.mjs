import node from '@astrojs/node';
import { defineConfig } from 'astro/config';
import { defaultClientConditions } from 'vite';

export default defineConfig({
  site: 'https://pixora.visomi.dev',
  adapter: node({ mode: 'middleware' }),
  logger: { entrypoint: new URL('./src/logger.js', import.meta.url) },
  output: 'server',
  outDir: '../../../dist/apps/web/site',
  trailingSlash: 'always',
  build: { inlineStylesheets: 'never' },
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'es'],
    routing: { prefixDefaultLocale: true, redirectToDefaultLocale: true },
  },
  devToolbar: { enabled: false },
  vite: {
    build: { assetsInlineLimit: 0, sourcemap: 'hidden' },
    resolve: { conditions: ['@pixora/source', ...defaultClientConditions], dedupe: ['pixi.js'] },
    css: { postcss: { plugins: [] } },
  },
});
