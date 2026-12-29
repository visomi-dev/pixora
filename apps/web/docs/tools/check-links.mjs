import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { requireAreaIntroduction } from './api-areas.mjs';
import { docsBase, expandSamples, linkGuideApi } from './markdown.mjs';

const output = fileURLToPath(new URL('../../../../dist/apps/web/docs/', import.meta.url));
const origin = 'https://pixora.visomi.dev';
const base = docsBase(process.env.DOCS_BASE_PATH);
const gatewayRoutes = new Set(['/', '/play/']);
const files = new Set(
  readdirSync(output, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(output.length)),
);
const html = new Map();
const errors = [];
const publicRoutes = JSON.parse(readFileSync(new URL('./public-routes.json', import.meta.url), 'utf8'));
let checked = 0;

function check(href, source) {
  const url = new URL(href.replaceAll('&amp;', '&'), `${origin}${base}${source}`);

  if (url.origin !== origin || (gatewayRoutes.has(url.pathname) && !url.hash)) {
    return;
  }

  if (!url.pathname.startsWith(base)) {
    errors.push(`${source}: ${href} escapes ${base}`);

    return;
  }

  const path = decodeURIComponent(url.pathname.slice(base.length));
  const target = files.has(path) ? path : `${path.replace(/\/?$/, '/').replace(/^\//, '')}index.html`;

  checked += 1;

  if (!files.has(target)) {
    errors.push(`${source}: ${href} is missing`);

    return;
  }

  if (url.hash && html.has(target) && !html.get(target).ids.has(decodeURIComponent(url.hash.slice(1)))) {
    errors.push(`${source}: ${href} has no matching anchor`);
  }
}

for (const file of files) {
  if (!file.endsWith('.html')) {
    continue;
  }

  const body = readFileSync(join(output, file), 'utf8');
  const ids = new Set();

  for (const [, id] of body.matchAll(/<[^>]*?\sid="([^"]+)"/g)) {
    assert.ok(!ids.has(id), `Duplicate ID: ${file}#${id}`);
    ids.add(id);
  }

  html.set(file, { body, ids });
}

for (const [route, anchors] of Object.entries(publicRoutes)) {
  assert.ok(html.has(route), `Public route is missing: ${route}`);
  for (const id of anchors) {
    assert.ok(html.get(route).ids.has(id), `Public anchor is missing: ${route}#${id}`);
  }
}

for (const [file, { body }] of html) {
  for (const [, href] of body.matchAll(/<[^>]*?\s(?:href|src|data-src|data-class-src)="([^"]+)"/g)) {
    check(href, file);
  }
}

const sitemap = readFileSync(join(output, 'sitemap.xml'), 'utf8');
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
const noindex = /<meta\b(?=[^>]*\sname=["']robots["'])[^>]*\scontent=["'](?:[^"']*[\s,])?noindex(?=[\s,"'])/i;
const refresh = /<meta\b[^>]*\shttp-equiv=["']refresh["']/i;
const indexableUrls = [...html]
  .filter(
    ([file, { body }]) =>
      file !== '404.html' && !file.startsWith('game/shooter/') && !noindex.test(body) && !refresh.test(body),
  )
  .map(([file]) => new URL(base + file.replace(/(^|\/)index\.html$/, '$1'), origin).href.replaceAll('&', '&amp;'));

assert.equal(new Set(sitemapUrls).size, sitemapUrls.length, 'Sitemap URLs must be unique');
assert.deepEqual(sitemapUrls.sort(), indexableUrls.sort(), 'Sitemap URLs must match indexable HTML pages');

for (const file of ['llms.txt', 'llms-full.txt']) {
  const body = readFileSync(join(output, file), 'utf8');

  assert.ok(body.includes(`${origin}${base}guides/installation/`), `${file} is missing the installation guide`);
  assert.ok(body.includes(`${origin}${base}guides/agent-skill/`), `${file} is missing the agent skill guide`);
  assert.ok(!body.includes(`${base}examples/`), `${file} includes a live example route`);

  for (const [href] of body.matchAll(/https:\/\/pixora\.visomi\.dev\/[^\s)]+/g)) {
    check(href, file);
  }
}

const skill = new URL('../../../../libs/core/skills/pixora/', import.meta.url);
const deployedDocs = `${origin}/docs/`;

for (const file of readdirSync(skill, { recursive: true }).filter((name) => name.endsWith('.md'))) {
  const body = readFileSync(new URL(file, skill), 'utf8');

  for (const [href] of body.matchAll(/https:\/\/pixora\.visomi\.dev\/docs\/[^\s)>]*/g)) {
    check(href.replace(deployedDocs, `${origin}${base}`), `skills/pixora/${file}`);
  }
}

const searchIndex = JSON.parse(readFileSync(join(output, 'search-index.json'), 'utf8'));
const guideResults = searchIndex.filter(({ s }) => s === 'Guide');

assert.ok(searchIndex.every(({ href }) => !href.startsWith(`${base}examples/`)));
assert.ok(guideResults.length > 0, 'Search index is missing guide suggestions');
for (const { t, d, href } of guideResults) {
  assert.ok(t.trim() && d.trim(), `Missing search title or description for ${href}`);
  check(href, 'search-index.json');
}

assert.ok(html.has('game/shooter/index.html'), 'The Lantern Harbor build is missing');
assert.ok(html.has('404.html'), 'The custom error page is missing');
assert.deepEqual(errors, []);
console.log(`Checked ${checked} local URLs across ${html.size} HTML pages, both text indexes, and the Pixora skill.`);

assert.throws(() => requireAreaIntroduction('Example'), /Example is missing an API area introduction/);
assert.throws(() => requireAreaIntroduction('Example', '  '), /Example is missing an API area introduction/);

for (const sample of ['layout forms', 'signals']) {
  const fence = (suffix) => `\`\`\`ts include=${sample}${suffix}\n\n\`\`\``;

  assert.equal(expandSamples(fence(' demo')), expandSamples(fence('')), 'Demo fences preserve plain text samples');
}

const textBlock = '```text\nsrc/\n└── main.ts\n```';

assert.equal(expandSamples(textBlock), textBlock);
assert.ok(expandSamples(textBlock, { interactive: true }).includes('<figcaption><span>Text</span>'));

const names = new Map([['Layout', '/docs/api/type-aliases/Layout/']]);
const heading = '<h2>Using <code>Layout</code></h2>';
const existingLink = '<a href="/existing/"><code>Layout</code></a>';
const block = '<pre class="astro-code"><code>Layout</code></pre>';
const paragraph = '<p><code>layout</code> <code>Layout.root</code> <code>Layout</code> <code>Layout</code></p>';
const linked = paragraph.replace(
  '<code>Layout</code>',
  '<a class="ref" href="/docs/api/type-aliases/Layout/"><code>Layout</code></a>',
);

assert.equal(
  linkGuideApi(heading + existingLink + block + paragraph + heading + paragraph, names),
  heading + existingLink + block + linked + heading + linked,
  'Link the first exact inline export per section, outside headings, existing links, and code blocks',
);
