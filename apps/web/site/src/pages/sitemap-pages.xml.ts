import type { APIRoute } from 'astro';

import { locales } from '../i18n';

export const prerender = true;

export const GET: APIRoute = ({ site }) => {
  const url = (path: string) => new URL(path, site).href;
  const alternates = [...locales.map((locale) => [locale, url(`/${locale}/`)]), ['x-default', url('/en/')]];
  const links = alternates.map(
    ([language, href]) => `    <xhtml:link rel="alternate" hreflang="${language}" href="${href}" />`,
  );

  return new Response(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
      ...locales.flatMap((locale) => ['  <url>', `    <loc>${url(`/${locale}/`)}</loc>`, ...links, '  </url>']),
      `  <url><loc>${url('/play/')}</loc></url>`,
      '</urlset>',
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
};
