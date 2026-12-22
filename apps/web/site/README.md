# Pixora marketing site

The static Astro site is the home page at [pixora.visomi.dev](https://pixora.visomi.dev/). Tailwind supplies the styles, and the fonts and Lantern Harbor artwork are served locally.

From the workspace root, use `pnpm nx serve web-site` for Astro development or `pnpm nx build web-site` to write `dist/apps/web/site/`. Use `pnpm nx serve web-gateway` to preview the site together with its docs and game links. Express serves the site's `client/` assets and mounts the Astro Node middleware from `server/entry.mjs` to render pages on request.

The root redirects to `/en/`. English and Spanish pages share the templates under `src/pages/[locale]/` and take their copy from `src/i18n.ts`. The language links keep visitors on the corresponding page. The site uses external stylesheets and plain links for the gateway's Content Security Policy.

Run `pnpm nx test web-site` to check the Astro output and `pnpm nx e2e web-site` to test both locales through the compiled gateway.

The pnpm patches for Astro and its Node adapter keep request URLs and exception details out of production logs and hand failures to the gateway. Re-evaluate both patches whenever Astro or the adapter is upgraded.
