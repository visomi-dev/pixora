import { readFile } from 'node:fs/promises';

export const loadingPrefix = '/__dev/live-reload';

export async function createLoadingPage() {
  const [html, css] = await Promise.all(
    ['html', 'css'].map((extension) => readFile(new URL(`./loading-page.${extension}`, import.meta.url), 'utf8')),
  );

  return { html, css };
}
