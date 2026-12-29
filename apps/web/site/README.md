# Pixora marketing site

The Astro site renders the bilingual Puerto landing page at [pixora.visomi.dev](https://pixora.visomi.dev/). The root redirects to `/en/`. The `/es/` and `/en/` pages share components under `src/components/`; the landing copy lives in `src/landing-copy.ts`. Language links keep the query string. Landing styles and self-hosted fonts are configured in `src/styles/global.css`.

The harbor and signals stage are Pixora scenes under `src/scenes/`. The browser loads them after the first paint and when their artwork approaches the viewport. The WebP posters in `public/art/` come from the first antialiased scene frame. To refresh them, capture the canvases with reduced motion at phone, tablet and desktop dimensions, including both languages on phones where the copy changes the scene geometry. The 1200 × 630 JPEG social cards combine a harbor frame with the localized headline. Scenes start at up to 2× device resolution and can drop once to 1.5× if the first two seconds of visible animation are persistently slow. The site keeps the small ship and lantern silhouettes locally to preserve the Nx app boundary. The examples in `src/samples/` are type-checked by the build and rendered from source.

Run `pnpm nx serve web-site` for Astro development or `pnpm nx build web-site` to produce `dist/apps/web/site/`. The gateway serves the `client/` assets and mounts `server/entry.mjs`. Use `pnpm nx serve web-gateway` to preview the home, docs, and game together.

`/robots.txt` announces `/sitemap.xml`, which links to the site and documentation sitemaps.

Run `pnpm nx test web-site` to check the output and `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium pnpm nx e2e web-site` for browser checks through the compiled gateway.

The pnpm patches for Astro and its Node adapter keep request URLs and exception details out of production logs and hand failures to the gateway. Re-evaluate both patches whenever Astro or the adapter is upgraded.
