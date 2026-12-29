import type { APIRoute } from 'astro';

import { modules, pages } from '../api-data';
import { guides, sitePath } from '../navigation';

export const GET: APIRoute = ({ site }) => {
  const paths = [
    '',
    'guides/',
    ...guides.map(({ slug }) => `guides/${slug}/`),
    'api/',
    ...[...modules, ...pages].map(({ route }) => `api/${route}/`),
    'contributing/',
    'game/',
    'beacon/',
    'shared-world/',
  ];
  const locations = paths.map((path) => new URL(sitePath(path), site).href.replaceAll('&', '&amp;'));

  return new Response(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...locations.map((location) => `  <url><loc>${location}</loc></url>`),
      '</urlset>',
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
};
