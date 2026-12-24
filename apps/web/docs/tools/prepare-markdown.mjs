import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

import { docsBase, expandSamples, rewriteApiLinks } from './markdown.mjs';

const api = new URL('../.generated/api/', import.meta.url);
const base = docsBase(process.env.DOCS_BASE_PATH);

const guideDir = new URL('../guides/', import.meta.url);
const rendered = new URL('../.generated/guides/', import.meta.url);

mkdirSync(rendered, { recursive: true });

const guideSources = {};

for (const file of readdirSync(guideDir).filter((name) => name.endsWith('.md'))) {
  const source = readFileSync(new URL(file, guideDir), 'utf8');

  writeFileSync(new URL(file, rendered), expandSamples(source, { interactive: true, base }));
  guideSources[file.slice(0, -3)] = expandSamples(source)
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')
    .trim();
}

writeFileSync(new URL('../.generated/guide-text.json', import.meta.url), JSON.stringify(guideSources));

for (const file of readdirSync(api, { recursive: true }).filter((name) => name.endsWith('.md'))) {
  const path = new URL(file, api);

  writeFileSync(path, rewriteApiLinks(readFileSync(path, 'utf8'), file, base));
}
