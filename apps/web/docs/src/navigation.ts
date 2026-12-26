import type { MarkdownInstance } from 'astro';

export const repository = 'https://github.com/visomi-dev/pixora';
export const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');

export function sitePath(path = ''): string {
  return base + path;
}

type Guide = MarkdownInstance<{ title: string; description: string; order: number }>;

const markdown = import.meta.glob<Guide>('../.generated/guides/*.md', { eager: true });
const [guideSources = {}] = Object.values(
  import.meta.glob<Record<string, string>>('../.generated/guide-text.json', { eager: true, import: 'default' }),
);

export const guides = Object.entries(markdown)
  .map(([file, { frontmatter, compiledContent, getHeadings }]) => ({
    ...frontmatter,
    slug: file.slice('../.generated/guides/'.length, -3),
    body: guideSources[file.slice('../.generated/guides/'.length, -3)],
    compiledContent,
    headings: getHeadings(),
  }))
  .sort((first, second) => first.order - second.order);

export const guideGroups = [
  { title: 'Start', slugs: ['installation', 'first-game', 'style-guide', 'eslint'] },
  { title: 'Core ideas', slugs: ['signals', 'objects', 'dependency-injection'] },
  {
    title: 'Build your game',
    slugs: ['scenes-and-overlays', 'input-and-events', 'assets-and-tweens', 'layout'],
  },
  { title: 'Go further', slugs: ['agent-skill', 'optional-3d', 'sound', 'server-backed-games'] },
].map(({ title, slugs }) => ({ title, guides: guides.filter(({ slug }) => slugs.includes(slug)) }));

export const readingPath = guideGroups.flatMap((group) => group.guides);
