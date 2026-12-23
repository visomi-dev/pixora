import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const shikiStyle = /(<(?:pre|span)\b[^>]*?) style="(--shiki-[^"]+)"/g;

const syntaxColors = {
  light: {
    '6a737d': '#53656e',
    e36209: '#9a4a12',
    '005cc5': '#0a6a5d',
    '032f62': '#1d5a8a',
    '6f42c1': '#6a3fa0',
    '24292e': '#17252d',
    d73a49: '#9b2f73',
    '22863a': '#0a6a5d',
  },
  dark: {
    '6a737d': '#9fb0b7',
    ffab70: '#f7bd7f',
    '79b8ff': '#7edcc6',
    '9ecbff': '#93cdf2',
    b392f0: '#c9b3f7',
    e1e4e8: '#e4ecee',
    f97583: '#f0a3d9',
    '85e89d': '#8ee3cf',
  },
};

async function moveStyles(dir) {
  const files = await readdir(dir, { recursive: true, withFileTypes: true });
  const rules = new Map();

  // Both Markdown and Astro's Code component emit Shiki theme colors as style attributes.
  for (const file of files.filter((entry) => entry.isFile() && entry.name.endsWith('.html'))) {
    const path = join(file.parentPath, file.name);
    const html = await readFile(path, 'utf8');
    const updated = html.replaceAll(shikiStyle, (_match, tag, original) => {
      const style = original.replaceAll(/(--shiki-(light|dark):)#([a-f0-9]{6})/gi, (color, property, theme, hex) =>
        syntaxColors[theme][hex.toLowerCase()] ? `${property}${syntaxColors[theme][hex.toLowerCase()]}` : color,
      );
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
