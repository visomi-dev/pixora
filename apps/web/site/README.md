# Pixora marketing site

The static Astro site is the home page at [pixora.visomi.dev](https://pixora.visomi.dev/). Tailwind supplies the styles, and the fonts and Lantern Harbor artwork are served locally.

From the workspace root, use `pnpm nx serve web-site` for Astro development or `pnpm nx build web-site` to write `dist/apps/web/site/`. Use `pnpm nx serve web-gateway` to preview the site together with its docs and game links. The gateway's test target checks the built site's local links and images.
