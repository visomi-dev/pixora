import type { MarkdownInstance } from 'astro';

export const repository = 'https://github.com/visomi-dev/pixora';
export const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');

export function sitePath(path = ''): string {
  return base + path;
}

type Guide = MarkdownInstance<{ title: string; description: string; order: number }>;

const markdown = import.meta.glob<Guide>('../.generated/guides/*.md', { eager: true });
const guideSources = import.meta.glob<string>('../.generated/guides/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
});

export const guides = Object.entries(markdown)
  .map(([file, { frontmatter, Content, getHeadings }]) => ({
    ...frontmatter,
    slug: file.slice('../.generated/guides/'.length, -3),
    body: guideSources[file]?.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim(),
    Content,
    headings: getHeadings(),
  }))
  .sort((first, second) => first.order - second.order);

export const guideGroups = [
  { title: 'Start', color: 'teal', slugs: ['installation', 'first-game'] },
  { title: 'Core ideas', color: 'mint', slugs: ['signals', 'objects', 'dependency-injection'] },
  {
    title: 'Build your game',
    color: 'pink',
    slugs: ['scenes-and-overlays', 'input-and-events', 'assets-and-tweens', 'layout'],
  },
  { title: 'Go further', color: 'amber', slugs: ['optional-3d', 'sound', 'server-backed-games'] },
].map(({ title, color, slugs }) => ({ title, color, guides: guides.filter(({ slug }) => slugs.includes(slug)) }));

export const readingPath = guideGroups.flatMap((group) => group.guides);
