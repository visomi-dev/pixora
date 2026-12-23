import type { APIRoute } from 'astro';

import { publicPages } from '../api-data';
import { readingPath, sitePath } from '../navigation';

export const GET: APIRoute = () =>
  Response.json([
    ...readingPath.flatMap(({ title, description, headings, slug }) => {
      const href = sitePath(`guides/${slug}/`);

      return [
        { t: title, d: description, s: 'Guide', href },
        ...headings.map(({ text, slug: anchor }) => ({ t: text, d: title, s: 'Heading', href: `${href}#${anchor}` })),
      ];
    }),
    ...publicPages.map(({ name, description, route, kind, area }) => ({
      t: name,
      d: description,
      s: area ? `${kind} · ${area}` : kind,
      api: true,
      href: sitePath(`api/${route}/`),
    })),
  ]);
