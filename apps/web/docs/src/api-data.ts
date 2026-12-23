export type Member = { id: string; name: string; type: string; detail: string; flag?: string; defaultValue?: string };
export type Section = {
  id: string;
  title: string;
  text?: string[];
  notes?: string[];
  members?: Member[];
  groups?: { name: string; members: Member[] }[];
};
export type ApiPage = {
  route: string;
  name: string;
  kind: string;
  area?: string;
  summary: string;
  description: string;
  importLine?: string;
  experimental?: boolean;
  upstream?: string;
  examples: { code: string; language: 'ts' | 'js' | 'sh'; caption?: string }[];
  sections: Section[];
  aliases: string[];
  anchors: string[];
  guides: string[];
};

type ApiData = {
  pages: ApiPage[];
  areas: { name: string; id: string; introduction: string; routes: string[] }[];
  modules: { name: string; route: string; prefix: string }[];
};

const { pages, areas, modules } = Object.values(
  import.meta.glob<ApiData>('../.generated/reference.json', { eager: true, import: 'default' }),
)[0] ?? { pages: [], areas: [], modules: [] };

export { pages, areas, modules };
export const pagesByRoute = new Map(pages.map((page) => [page.route, page]));
export const publicPages = pages.filter(({ area }) => area !== undefined);
