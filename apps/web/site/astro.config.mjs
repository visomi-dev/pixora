import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://pixora.visomi.dev',
  output: 'static',
  outDir: '../../../dist/apps/web/site',
  trailingSlash: 'always',
  build: { inlineStylesheets: 'never' },
  devToolbar: { enabled: false },
  vite: {
    build: { assetsInlineLimit: 0 },
    plugins: [tailwindcss()],
    css: { postcss: { plugins: [] } },
  },
});
