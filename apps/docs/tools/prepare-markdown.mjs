import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

import { docsBase, expandSamples, rewriteApiLinks } from './markdown.mjs';

const guides = new URL('../guides/', import.meta.url);
const generated = new URL('../.generated/', import.meta.url);
const renderedGuides = new URL('guides/', generated);
const api = new URL('api/', generated);
const base = docsBase(process.env.DOCS_BASE_PATH);

mkdirSync(renderedGuides, { recursive: true });

for (const file of readdirSync(guides).filter((name) => name.endsWith('.md'))) {
  const source = readFileSync(new URL(file, guides), 'utf8');

  writeFileSync(new URL(file, renderedGuides), expandSamples(source));
}

for (const file of readdirSync(api, { recursive: true }).filter((name) => name.endsWith('.md'))) {
  const path = new URL(file, api);
  const source = readFileSync(path, 'utf8');

  writeFileSync(path, rewriteApiLinks(source, file, base));
}
