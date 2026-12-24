import { readFile } from 'node:fs/promises';

export const loadingPrefix = '/__dev/live-reload';

const brandFiles = ['loader.css', 'pixora-loader-smil.svg', 'isotype.svg', 'favicon.svg', 'favicon-dark.svg'];

export async function createLoadingPage() {
  const [html, css] = await Promise.all(
    ['html', 'css'].map((extension) => readFile(new URL(`./loading-page.${extension}`, import.meta.url), 'utf8')),
  );

  const brand = await Promise.all(
    brandFiles.map(async (name) => {
      const body = await readFile(new URL(`../../assets/brand/${name}`, import.meta.url));

      return /** @type {const} */ ([
        `${loadingPrefix}/brand/${name}`,
        { type: name.endsWith('.css') ? 'text/css' : 'image/svg+xml', body },
      ]);
    }),
  );

  return { html, css, brand: new Map(brand) };
}
