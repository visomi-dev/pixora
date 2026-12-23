import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const shikiStyle = /(<(?:pre|span)\b[^>]*?) style="(--shiki-[^"]+)"/g;

// Keep Shiki's token scopes and use harbor colors for their foregrounds and surfaces.
const harborColors = {
  '#6a737d': '#506a70',
  '#e36209': '#99501b',
  '#ffab70': '#ffc97e',
  '#005cc5': '#09564c',
  '#79b8ff': '#88ead2',
  '#032f62': '#154362',
  '#9ecbff': '#91dafa',
  '#6f42c1': '#67408f',
  '#b392f0': '#cbb4fa',
  '#24292e': '#102635',
  '#e1e4e8': '#eafaf6',
  '#d73a49': '#802b66',
  '#f97583': '#f3a9e0',
  '#22863a': '#23643d',
  '#85e89d': '#a5dfac',
};

async function moveStyles(dir) {
  const files = await readdir(dir, { recursive: true, withFileTypes: true });
  const rules = new Map();

  // Both Markdown and Astro's Code component emit Shiki theme colors as style attributes.
  for (const file of files.filter((entry) => entry.isFile() && entry.name.endsWith('.html'))) {
    const path = join(file.parentPath, file.name);
    const html = await readFile(path, 'utf8');
    const updated = html.replaceAll(shikiStyle, (_match, tag, original) => {
      const style = original
        .replace('--shiki-light-bg:#fff', '--shiki-light-bg:#f2f8f5')
        .replace('--shiki-dark-bg:#24292e', '--shiki-dark-bg:#04101b')
        .replaceAll(/(--shiki-(light|dark):)(#[\da-f]{6})/gi, (_color, property, theme, hex) => {
          const color =
            theme === 'dark' && hex.toLowerCase() === '#6a737d' ? '#b3d0d2' : harborColors[hex.toLowerCase()];

          return property + (color ?? hex);
        });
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
