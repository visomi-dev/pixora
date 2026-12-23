import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Deserializer, FileRegistry, Logger, ReflectionKind as Kind, makeRecursiveVisitor } from 'typedoc';

import { apiAreas, apiRouteAliases, requireAreaIntroduction, slugify } from './api-areas.mjs';
import { inputDefault, omitRepeatedDefault } from './input-defaults.mjs';
import { docsBase } from './markdown.mjs';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const raw = readJson('../.generated/model.json');
const legacy = readJson('./public-routes.json');
const { externalSymbolLinkMappings: external } = readJson('../typedoc.json');
const project = new Deserializer(new Logger()).reviveProject(raw.name, raw, {
  projectRoot: fileURLToPath(new URL('../../../../', import.meta.url)),
  registry: new FileRegistry(),
});
const base = docsBase(process.env.DOCS_BASE_PATH);
const kinds = new Map([
  [Kind.Class, ['classes', 'Class']],
  [Kind.Interface, ['interfaces', 'Interface']],
  [Kind.TypeAlias, ['type-aliases', 'Type']],
  [Kind.Variable, ['variables', 'Constant']],
  [Kind.Function, ['functions', 'Function']],
]);

const routeById = new Map();
const declarations = [];
const modules = [];
const services = new Set(['Viewport', 'Layout', 'Input', 'SceneManager', 'EventBus', 'AssetRegistry']);
const publicModules = new Set(['3d', 'sound']);

function collect(container, prefix = '', source = 'pixora') {
  for (const node of container.children ?? []) {
    if (node.kind === Kind.Module) {
      const path = prefix + node.name.replaceAll(' ', '-');
      const route = `${path}/index`;

      routeById.set(node.id, route);
      modules.push({ route, name: node.name, prefix: `${path}/` });
      collect(node, `${path}/`, publicModules.has(path) ? `pixora/${path}` : null);
      continue;
    }

    const [segment, kind] = kinds.get(node.kind) ?? [];

    assert.ok(segment, `Unsupported API kind for ${node.name}`);
    const path = `${prefix + segment}/${node.name}`;
    let route = path;
    let suffix = 0;

    while (
      (route.toLowerCase() === 'variables/input' && node.name === 'Input') ||
      declarations.some((entry) => entry.route.toLowerCase() === route.toLowerCase())
    ) {
      route = `${path}-${++suffix}`;
    }

    routeById.set(node.id, route);
    declarations.push({ node, route, kind, isPublic: source !== null, source });
  }
}

collect(project);

const publicApi = new Map();

for (const entry of declarations.filter(({ isPublic }) => isPublic)) {
  const { node } = entry;

  if (!publicApi.has(node.name)) {
    publicApi.set(node.name, []);
  }

  publicApi.get(node.name).push(entry);
}

const assigned = new Set();
const areas = Object.entries(apiAreas).map(([name, { introduction, exports }]) => {
  const routes = exports.split(' ').map((symbol) => {
    assert.ok(!assigned.has(symbol), `${symbol} is assigned to two API areas`);
    const entries = publicApi.get(symbol);

    assert.ok(entries?.length, `${name} names missing export ${symbol}`);
    assigned.add(symbol);
    for (const entry of entries) {
      entry.area = name;
    }

    return entries[0].route;
  });

  return { name, id: slugify(name), introduction: requireAreaIntroduction(name, introduction), routes };
});

assert.deepEqual(
  [...publicApi.keys()].filter((name) => !assigned.has(name)),
  [],
  'Public exports missing an API area',
);

for (const name of services) {
  const entries = publicApi.get(name) ?? [];

  assert.deepEqual(
    entries.map(({ node }) => node.kind),
    [Kind.TypeAlias, Kind.Variable],
    `Expected a type and token for ${name}`,
  );
  const [entry, token] = entries;

  entry.kind = 'Service';
  entry.token = token.node;
  entry.aliases = [token.route];
  token.redirect = true;
  routeById.set(token.node.id, entry.route);
}

function escape(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function reflectionUrl(reflection) {
  if (!reflection || typeof reflection !== 'object' || !('id' in reflection)) {
    return;
  }

  const route = routeById.get(reflection.id);

  if (route) {
    return `${base}api/${route}/`;
  }

  const parent = reflection.parent && routeById.get(reflection.parent.id);

  if (parent && reflection.kindOf([Kind.Method, Kind.Accessor, Kind.Property])) {
    return `${base}api/${parent}/#${reflection.name.toLowerCase()}`;
  }
}

function link(label, href) {
  return href ? `<a href="${escape(href)}">${label}</a>` : label;
}

function partText({ kind, text }) {
  return kind === 'code' ? text.replaceAll(/^`+|`+$/g, '') : text;
}

function render(parts = [], textOf = partText) {
  return parts
    .map((part) => {
      const text = escape(textOf(part));

      if (part.kind === 'code') {
        return `<code>${text}</code>`;
      }

      if (part.kind === 'inline-tag') {
        const url =
          typeof part.target === 'string' && /^https?:\/\//.test(part.target)
            ? part.target
            : reflectionUrl(part.target);

        return link(text, url);
      }

      return text;
    })
    .join('')
    .trim();
}

function references(value, links) {
  value?.visit(
    makeRecursiveVisitor({
      reflection: ({ declaration }) => {
        for (const child of declaration.children ?? []) {
          references(child.type, links);
        }
        for (const entry of declaration.signatures ?? []) {
          references(entry.type, links);
          for (const parameter of entry.parameters ?? []) {
            references(parameter.type, links);
          }
        }
      },
      reference: (ref) => {
        const url = reflectionUrl(ref.reflection) ?? ref.externalUrl ?? external[ref.package]?.[ref.qualifiedName];

        if (url) {
          links.set(ref.name, url);
        }
      },
    }),
  );
}

function linkTypes(text, links) {
  return [...text.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"|'[^'\\]*(?:\\.[^'\\]*)*'|[\w$]+|[^\w$]/g)]
    .map(([part]) => link(escape(part), links.get(part)))
    .join('');
}

function type(value) {
  assert.ok(value, 'Missing type in the API model');
  const links = new Map();

  references(value, links);

  return linkTypes(value.toString(), links);
}

function generics(parameters = []) {
  if (!parameters.length) {
    return '';
  }

  return `&lt;${parameters
    .map(
      (param) =>
        escape(param.name) +
        (param.type ? ` extends ${type(param.type)}` : '') +
        (param.default ? ` = ${type(param.default)}` : ''),
    )
    .join(', ')}&gt;`;
}

function signature(value, label = escape(value.name)) {
  const params = (value.parameters ?? []).map((parameter) => {
    const { name, flags, defaultValue } = parameter;
    const rest = flags.isRest ? '...' : '';
    const optional = flags.isOptional ? '?' : '';
    const initial = defaultValue && defaultValue !== '...' ? ` = ${escape(defaultValue)}` : '';

    return `${rest}${escape(name)}${optional}: ${type(parameter.type)}${initial}`;
  });

  return `${label}${generics(value.typeParameters)}(${params.join(', ')}): ${type(value.type)}`;
}

const getTags = (comment, ...tags) => comment?.blockTags.filter(({ tag }) => tags.includes(tag)) ?? [];
const paragraphs = (html) => html.split(/\n\s*\n/).filter(Boolean);
const unique = (values) => [...new Set(values.filter(Boolean))];
const badges = (value) => value?.comment?.modifierTags.has('@experimental');

function examplesFor(comments) {
  const examples = new Map();

  for (const { content } of comments.flatMap((comment) => getTags(comment, '@example'))) {
    const contentText = content
      .map(({ text }) => text)
      .join('')
      .trim();
    const fence = /^\x60{3}(\w*)\r?\n([\s\S]*?)^\x60{3}/gm;

    for (const match of contentText.matchAll(fence)) {
      const [, language, code] = match;
      const caption = contentText.slice(0, match.index).trim();

      examples.set(code, {
        code,
        language: ['ts', 'js', 'sh'].includes(language) ? language : 'ts',
        caption: match.index && !caption.includes('\x60\x60\x60') ? caption : undefined,
      });
    }

    if (!contentText.includes('\x60\x60\x60') && contentText) {
      examples.set(contentText, { code: contentText, language: 'ts' });
    }
  }

  return [...examples.values()];
}

function reactiveFields(value, seen = new Set()) {
  if (!value || seen.has(value)) {
    return [];
  }

  seen.add(value);

  if (value.type === 'reflection') {
    return value.declaration.children ?? [];
  }

  if (value.type === 'intersection') {
    return value.types.flatMap((item) => reactiveFields(item, seen));
  }

  if (value.type === 'reference') {
    const declaration = value.reflection;

    return declaration?.children ?? reactiveFields(declaration?.type, seen);
  }

  return [];
}

function resolvedOptions(node) {
  if (node.type?.type !== 'reference' || node.type.name !== 'Reactive') {
    return;
  }

  const fields = reactiveFields(node.type.typeArguments?.[0]);

  if (fields.length) {
    return [...new Map(fields.map((field) => [field.name, field])).values()];
  }
}

function membersFor(node) {
  const elements = [...(node.children ?? [])];

  if (node.type?.type === 'reflection') {
    elements.push(...(node.type.declaration.children ?? []));
  }

  if (node.type?.type === 'intersection') {
    for (const part of node.type.types) {
      if (part.type === 'reflection') {
        elements.push(...(part.declaration.children ?? []));
      }
    }
  }

  return elements;
}

function memberDetail(member, signatures, defaultValue) {
  const comments = [member.comment, member.getSignature?.comment, ...signatures.map(({ comment }) => comment)];
  const summaries = comments.map((comment) => {
    const parts = (comment?.summary ?? []).map((part) => ({ ...part, text: partText(part) }));

    return render(omitRepeatedDefault(parts, defaultValue), ({ text }) => text);
  });
  const params = signatures.flatMap(({ parameters = [] }) =>
    parameters.flatMap((parameter) => {
      const description = render(parameter.comment?.summary);

      return description ? [`<code>${escape(parameter.name)}</code> ${description}`] : [];
    }),
  );
  const throws = comments.flatMap((comment) =>
    getTags(comment, '@throws').map(({ content }) => `Throws ${render(content)}`),
  );

  return unique([...summaries, ...params, ...throws])
    .map((paragraph) => `<p>${paragraph}</p>`)
    .join('');
}

function isInput(member) {
  return member.type?.type === 'reference' && member.type.name === 'InputSignal';
}

function isRequiredInput(member) {
  return member.type.typeArguments?.[1]?.value === true;
}

function describeMember(member, id) {
  const input = isInput(member);
  const required = input && isRequiredInput(member);
  const memberType = input ? member.type.typeArguments[0] : (member.type ?? member.getSignature?.type);
  const signatures = member.signatures ?? [];
  const name = member.kind === Kind.Constructor ? `new ${member.parent.name}` : member.name;
  const flag = input || member.flags.isOptional ? 'Optional' : undefined;
  const defaultValue = input && !required ? inputDefault(project, member) : undefined;

  return {
    id,
    name,
    type: signatures.length ? signatures.map((item) => signature(item, '')).join('<br>') : type(memberType),
    detail: memberDetail(member, signatures, defaultValue),
    flag: required ? 'Required' : flag,
    defaultValue,
  };
}

const guideText = readJson('../.generated/guide-text.json');

function guideUses(slug, name) {
  // Match identifiers in imports, code samples and inline API references.
  return new RegExp(`(?<![\\w$])${name.replaceAll('$', '\\$')}(?![\\w$])`).test(guideText[slug]);
}

function signatureInfo(node) {
  const typeDeclaration = node.type?.type === 'reflection' ? node.type.declaration : undefined;
  const topSignatures = node.signatures ?? typeDeclaration?.signatures ?? [];
  const constructor = node.children?.find((item) => item.kind === Kind.Constructor);
  const constructors = constructor?.inheritedFrom ? [] : (constructor?.signatures ?? []);

  const signatures = topSignatures.length ? topSignatures : constructors.filter(({ parameters }) => parameters?.length);

  return { topSignatures, constructors, signatures };
}

function definition(add, node, token, { topSignatures, constructors, signatures }) {
  if (signatures.length) {
    const name = !topSignatures.length && constructors.length ? `new ${node.name}` : node.name;

    const notes = topSignatures.length ? [] : unique(signatures.map(({ comment }) => render(comment?.summary)));

    add('Signature', { text: signatures.map((item) => signature(item, escape(name))), notes });

    return;
  }

  if (constructors.length) {
    return;
  }

  if (node.kindOf([Kind.Class, Kind.Interface])) {
    const classKeyword = node.flags.isAbstract ? 'abstract class ' : 'class ';
    const keyword = node.kind === Kind.Class ? classKeyword : 'interface ';
    const bases = (node.extendedTypes ?? []).map(type);
    const extension = bases.length ? ` extends ${bases.join(', ')}` : '';

    add('Definition', { text: [`${keyword}${escape(node.name)}${generics(node.typeParameters)}${extension}`] });

    return;
  }

  if (node.type) {
    const separator = node.kind === Kind.TypeAlias ? ' = ' : ': ';

    add('Definition', { text: [`${escape(node.name)}${generics(node.typeParameters)}${separator}${type(node.type)}`] });
  } else if (token?.type) {
    add('Definition', { text: [`${escape(token.name)}: ${type(token.type)}`] });
  }
}

function addOptions(add, properties, row, resolved) {
  if (!properties.length) {
    return;
  }

  const allOptional = properties.every(({ flags }) => flags.isOptional);
  const text = [];

  if (resolved) {
    const signal = publicApi.get('ReadonlySignal')[0].node;
    const href = reflectionUrl(signal);

    text.push(`Each option accepts a plain value or a ${link('read-only signal', href)}.`);
  }

  if (allOptional) {
    text.push('All fields are optional.');
  }

  add('Options', {
    notes: text.length ? [text.join(' ')] : [],
    members: properties.map((property) => {
      const member = row(property);

      return allOptional ? { ...member, flag: undefined } : member;
    }),
  });
}

function addMembers(add, node, signatures, options) {
  const memberGroups = new Map();

  for (const member of options ?? membersFor(node)) {
    if (member.kind === Kind.Constructor && !member.inheritedFrom) {
      continue;
    }

    const inherited = member.inheritedFrom;
    const declaring = project.getSymbolIdFromReflection(member)?.qualifiedName.split('.').slice(0, -1).join('.');
    const parent = inherited && (declaring || inherited.name.split('.').slice(0, -1).join('.'));
    const group = parent || '';

    if (!memberGroups.has(group)) {
      memberGroups.set(group, []);
    }

    memberGroups.get(group).push(member);
  }

  const usedIds = new Set();

  function row(member) {
    const stem = member.name.toLowerCase();
    let id = stem;
    let suffix = 0;

    while (usedIds.has(id)) {
      id = `${stem}-${++suffix}`;
    }
    usedIds.add(id);

    return describeMember(member, id);
  }

  const own = memberGroups.get('') ?? [];

  memberGroups.delete('');
  const inputs = own.filter(isInput).sort((a, b) => Number(isRequiredInput(b)) - Number(isRequiredInput(a)));
  const isOptions = options !== undefined || node.name.endsWith('Options');
  const parameters = [
    ...new Map(
      signatures
        .flatMap(({ parameters: items = [] }) => items)
        .map((item) => [`${item.name}:${item.type?.toString()}`, item]),
    ).values(),
  ];
  const properties = own.filter(
    (member) => !inputs.includes(member) && !member.flags.isProtected && member.kind !== Kind.Method,
  );

  if (isOptions) {
    addOptions(add, properties, row, options !== undefined);
  } else {
    add('Inputs', { members: inputs.map(row) });
  }

  add('Parameters', { members: parameters.map(row) });
  add('Properties', { members: isOptions ? [] : properties.map(row) });
  add('Methods', {
    members: own.filter((member) => !member.flags.isProtected && member.kind === Kind.Method).map(row),
  });

  return { own, memberGroups, row };
}

function addReturnsAndErrors(add, topSignatures, comments) {
  add('Returns', {
    text: topSignatures.length
      ? unique(
          topSignatures.map(
            (item) =>
              `<code>${type(item.type)}</code>${
                item.comment?.getTag('@returns') ? ` ${render(item.comment.getTag('@returns').content)}` : ''
              }`,
          ),
        )
      : [],
  });
  add('Errors', {
    text: unique(comments.flatMap((comment) => getTags(comment, '@throws').map(({ content }) => render(content)))),
  });
}

function sectionsFor({ node, token, info, comments, summaries, options }) {
  const sections = [];
  const add = (title, data) => {
    if (Object.values(data).some((value) => value.length)) {
      sections.push({ id: slugify(title), title, ...data });
    }
  };

  add('Remarks', {
    text: unique([
      ...summaries.flatMap(paragraphs),
      ...comments.flatMap((comment) =>
        getTags(comment, '@remarks', '@description', '@deprecated').flatMap(({ tag, content }) =>
          paragraphs((tag === '@deprecated' ? 'Deprecated. ' : '') + render(content)),
        ),
      ),
    ]),
  });

  if (!options) {
    definition(add, node, token, info);
  }

  const { own, memberGroups, row } = addMembers(add, node, info.signatures, options);
  const errorComments = [...comments, ...info.constructors.map(({ comment }) => comment)];

  addReturnsAndErrors(add, info.topSignatures, errorComments);
  add('For subclasses', { members: own.filter((member) => member.flags.isProtected).map(row) });
  add('Inherited', { groups: [...memberGroups].map(([name, entries]) => ({ name, members: entries.map(row) })) });

  return sections;
}

function renderPage({ node, token, route, aliases = [], area, kind, source, isPublic }) {
  const info = signatureInfo(node);
  const comments = [node.comment, ...info.topSignatures.map(({ comment }) => comment), token?.comment].filter(Boolean);
  const summaries = comments.map(({ summary }) => summary);
  const leadParts = summaries.find((parts) => parts.some((part) => partText(part).trim())) ?? [];
  const lead = render(leadParts);
  const remarks = unique(summaries.map((parts) => render(parts))).filter((text) => text !== lead);
  const options = resolvedOptions(node);
  const summary = options ? lead.replace(' Each field accepts a value or a read-only signal.', '') : lead;
  const description = leadParts.map(partText).join('').trim().replaceAll(/\s+/g, ' ');
  const sections = sectionsFor({ node, token, info, comments, summaries: remarks, options });
  const anchors = [route, ...aliases].flatMap((path) => legacy[`api/${path}/index.html`] ?? []);
  const examples = examplesFor([...comments, ...info.constructors.map(({ comment }) => comment)]);
  const guides = isPublic ? Object.keys(guideText).filter((slug) => guideUses(slug, node.name)) : [];
  const isType = node.kindOf([Kind.Interface, Kind.TypeAlias]) && !token;
  const upstream = isPublic && node.flags.isExternal ? project.getSymbolIdFromReflection(node)?.packageName : undefined;

  return {
    route,
    aliases,
    area,
    anchors: unique(anchors),
    name: node.name,
    kind,
    summary,
    description: description.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? description,
    importLine: isPublic ? `import ${isType ? 'type ' : ''}{ ${node.name} } from '${source}';` : undefined,
    upstream,
    experimental: badges(node) || info.signatures.some(badges),
    examples,
    sections,
    guides,
  };
}

const pages = declarations
  .filter(({ redirect }) => !redirect)
  .map((entry) => renderPage({ aliases: apiRouteAliases.get(entry.route), ...entry }));
const data = { pages, areas, modules };

writeFileSync(new URL('../.generated/reference.json', import.meta.url), `${JSON.stringify(data)}\n`);
