import { readFileSync } from 'node:fs';
import { posix } from 'node:path';

export function docsBase(value) {
  const path = (value ?? 'docs').replaceAll(/^\/+|\/+$/g, '');

  return path ? `/${path}/` : '/';
}

function sample(meta, body) {
  const match = /^include=([a-z][a-z0-9-]*(?:\/[a-z][a-z0-9-]*)*)( forms)?( demo)?$/.exec(meta ?? '');

  if (!match || body.trim()) {
    throw new Error('TypeScript guide code blocks must reference a sample.');
  }

  const [, name, forms, demo] = match;
  const read = (suffix) => {
    const code = readFileSync(new URL(`../samples/${name}${suffix}.ts`, import.meta.url), 'utf8').trimEnd();

    if (!code.trim()) {
      throw new Error(`Empty documentation sample: ${name}${suffix}`);
    }

    return code;
  };

  return {
    samples: forms ? { function: read('-functional'), class: read('') } : { single: read('') },
    demo: demo && name,
  };
}

const fence = (info, code) => `\`\`\`${info}\n${code}\n\`\`\``;
const copy = '<button class="copy" type="button" data-copy>Copy</button>';
const forms =
  '<span class="seg" role="group" aria-label="Code style"><button type="button" data-form-choice="function" aria-pressed="true">Function</button><button type="button" data-form-choice="class" aria-pressed="false">Class</button></span>';
const anchors = '<span id="function-definition"></span><span id="class-definition"></span>';
const label = (form) => (form === 'function' ? 'Function definition' : 'Class definition');

function resultStage(name, paired, base) {
  const route = `${base}examples/${name}/`;
  const src = paired ? `${route}function/` : route;
  const classSrc = paired ? ` data-class-src="${route}class/"` : '';

  return `<div class="sample-stage" data-example="${name}"><iframe title="Live example: ${name.replaceAll('-', ' ')}" data-src="${src}"${classSrc}></iframe><noscript><a href="${src}">Open the live example</a></noscript></div>`;
}

export function expandSamples(markdown, { interactive = false, base = docsBase() } = {}) {
  let pendingFormAnchors = anchors;

  return markdown.replaceAll(/^```([^\r\n]*)\r?\n([\s\S]*?)^```$/gm, (block, info, body) => {
    const language = info.trim().split(/\s+/)[0];
    const { samples, demo } =
      language === 'ts' ? sample(info.trim().slice(2).trim(), body) : { samples: { single: body.trimEnd() } };
    const paired = 'class' in samples;

    if (!interactive) {
      if (language !== 'ts') {
        return block;
      }

      return Object.entries(samples)
        .map(([form, code]) => (paired ? `### ${label(form)}\n\n` : '') + fence('ts', code))
        .join('\n\n');
    }

    const captions = { sh: 'Terminal', js: 'JavaScript', html: 'HTML', text: 'Text' };
    const caption = captions[language] ?? 'TypeScript';
    const figureAnchors = paired ? pendingFormAnchors : '';

    if (paired) {
      pendingFormAnchors = '';
    }

    return [
      `<figure class="code">${figureAnchors}<figcaption>${paired ? forms : `<span>${caption}</span>`}${copy}</figcaption>`,
      ...Object.entries(samples).flatMap(([form, code]) =>
        paired
          ? [
              `<div data-sample-form="${form}"><p class="form-label">${label(form)}</p>`,
              fence(language, code),
              '</div>',
            ]
          : [fence(language, code)],
      ),
      ...(demo ? [resultStage(demo, paired, base)] : []),
      '</figure>',
    ].join('\n\n');
  });
}

export function rewriteApiLinks(markdown, entry, base) {
  return markdown.replaceAll(/\]\(([^)\s]+\.md(?:#[^)]*)?)\)/g, (_, href) => {
    const [file, anchor] = href.split('#');

    if (/^(?:[a-z]+:|\/)/i.test(file)) {
      return `](${href})`;
    }

    const path = posix.join(posix.dirname(entry), file).slice(0, -3);
    const route = path === 'index' ? '' : `${path}/`;

    return `](${base}api/${route}${anchor ? `#${anchor}` : ''})`;
  });
}

export function linkGuideApi(html, exports) {
  const seen = new Set();
  // Astro has already rendered Markdown. Skip protected elements as complete HTML blocks.
  const tokens =
    /<!--(?:[\s\S]*?)-->|<(h[1-6]|a|pre)\b(?:[^"'>]|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1>|<code>([^<]*)<\/code>|<[^"'>]*(?:"[^"]*"[^"'>]*|'[^']*'[^"'>]*)*>/gi;

  return html.replaceAll(tokens, (token, block, code) => {
    if (block?.toLowerCase().startsWith('h')) {
      seen.clear();
    }

    const href = exports.get(code);

    if (!href || seen.has(code)) {
      return token;
    }

    seen.add(code);

    return `<a class="ref" href="${href}">${token}</a>`;
  });
}
