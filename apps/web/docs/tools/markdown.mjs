import { readFileSync } from 'node:fs';
import { posix } from 'node:path';

export function docsBase(value) {
  const path = (value ?? 'docs').replaceAll(/^\/+|\/+$/g, '');

  return path ? `/${path}/` : '/';
}

export function expandSamples(markdown) {
  return markdown.replaceAll(/^```([^\r\n]*)\r?\n([\s\S]*?)^```$/gm, (block, info, body) => {
    if (info === 'html' || info === 'sh') {
      return block;
    }

    const name = /^ts include=([a-z][a-z0-9-]*)$/.exec(info)?.[1];

    if (!name || body.trim()) {
      throw new Error('TypeScript guide code blocks must reference a sample.');
    }

    const code = readFileSync(new URL(`../samples/${name}.ts`, import.meta.url), 'utf8').trimEnd();

    return `\`\`\`ts\n${code}\n\`\`\``;
  });
}

function apiLink(href, entry, base) {
  const [file, anchor] = href.split('#');

  if (!file?.endsWith('.md') || /^(?:[a-z]+:|\/)/i.test(file)) {
    return href;
  }

  const path = posix.join(posix.dirname(entry), file).slice(0, -3);
  const route = path === 'index' ? '' : `${path}/`;

  return `${base}api/${route}${anchor ? `#${anchor}` : ''}`;
}

export function rewriteApiLinks(markdown, entry, base) {
  return markdown.replaceAll(/\]\(([^)\s]+\.md(?:#[^)]*)?)\)/g, (_, href) => `](${apiLink(href, entry, base)})`);
}
