import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const shikiStyle = /(<(?:pre|span)\b[^>]*?) style="(--shiki-[^"]+)"/g;

async function moveStyles(dir) {
  const files = await readdir(dir, { recursive: true, withFileTypes: true });
  const rules = new Map();

  // Both Markdown and Astro's Code component emit Shiki theme colors as style attributes.
  for (const file of files.filter((entry) => entry.isFile() && entry.name.endsWith('.html'))) {
    const path = join(file.parentPath, file.name);
    const html = await readFile(path, 'utf8');
    const updated = html.replaceAll(shikiStyle, (_match, tag, style) => {
      const id = createHash('sha256').update(style).digest('hex').slice(0, 12);

      rules.set(id, `[data-shiki="${id}"]{${style}}`);

      return `${tag} data-shiki="${id}"`;
    });

    if (updated !== html) {
      await writeFile(path, updated);
    }
  }

  const css = [...rules.values()].sort().join('\n');

  await writeFile(join(dir, '_astro/highlight.css'), css);
}

export const highlightStyles = {
  name: 'pixora-highlight-styles',
  hooks: {
    'astro:build:done': ({ dir }) => moveStyles(fileURLToPath(dir)),
  },
};
