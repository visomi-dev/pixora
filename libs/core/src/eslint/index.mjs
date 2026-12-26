import { emptyUpdate } from './empty-update.mjs';
import { canReplaceWithPixora, moduleSources } from './module-sources.mjs';
import { area, insideSubfolder, isDirectoryImport, scriptGlob, sourceFile } from './paths.mjs';

const guide = 'https://pixora.visomi.dev/docs/guides/style-guide/';
const kebabName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const defaultFolders = [
  'scene',
  'scenes',
  'object',
  'objects',
  'component',
  'components',
  'service',
  'services',
  'util',
  'utils',
  'helper',
  'helpers',
  'type',
  'types',
  'interface',
  'interfaces',
  'model',
  'models',
  'controller',
  'controllers',
  'constants',
];
const defaultGenericNames = ['util', 'utils', 'helper', 'helpers', 'common', 'misc', 'miscellaneous', 'stuff'];

const stringList = { type: 'array', uniqueItems: true, items: { type: 'string', minLength: 1 } };
const options = (properties) => [{ type: 'object', properties, additionalProperties: false }];
const metadata = (anchor, messages, schema = []) => ({
  type: 'suggestion',
  docs: { url: `${guide}#${anchor}` },
  schema,
  messages,
});

const rules = {
  'no-loose-files': {
    meta: metadata(
      'group-files-by-game-area',
      {
        entry: 'Move this file into an area in src/app/, or list its name as an entry if it starts an HTML page.',
        composition: 'Move this file into a game area. Keep only the composition module directly in src/app/.',
        outsideApp: 'Move this file into an area under src/app/.',
      },
      options({ entries: stringList, composition: { type: 'string', minLength: 1 } }),
    ),
    create(context) {
      const file = sourceFile(context);

      if (!file) {
        return {};
      }

      const { entries = ['main'], composition = 'game' } = context.options[0] ?? {};
      const name = file.parts.at(-1);
      const [first] = file.parts;
      const stem = name.replace(/\.(?:[cm]?[jt]s|[jt]sx)$/, '').replace(/\.(?:spec|test)$/, '');

      if (/\.d\.[cm]?ts$/.test(name)) {
        return {};
      }

      if (file.parts.length === 1) {
        return entries.includes(stem) ? {} : reportFile(context, 'entry');
      }

      if (first !== 'app') {
        return reportFile(context, 'outsideApp');
      }

      return file.parts.length === 2 && stem !== composition ? reportFile(context, 'composition') : {};
    },
  },
  'no-type-folders': {
    meta: metadata(
      'group-files-by-game-area',
      { typeFolder: 'Rename “{{name}}” for an area of the game, or move this file into the area that owns it.' },
      options({ folders: stringList }),
    ),
    create(context) {
      const file = sourceFile(context);
      const name = file && area(file.parts);
      const { folders = defaultFolders } = context.options[0] ?? {};

      return name && folders.includes(name.toLowerCase()) ? reportFile(context, 'typeFolder', { name }) : {};
    },
  },
  'area-boundaries': {
    meta: metadata('import-from-area-roots', {
      private: 'Import from a file directly in “{{area}}/”. Its subfolders are private.',
      shared:
        'Keep shared code independent of game areas. Move this dependency into shared/ or move the caller into an area.',
    }),
    create(context) {
      const file = sourceFile(context);

      if (!file) {
        return {};
      }

      const owner = area(file.parts);

      return moduleSources((_node, source, specifier) => {
        const request = specifier.replaceAll('\\', '/').split(/[?#]/, 1)[0];

        if (!/^\.{1,2}(?:\/|$)/.test(request) || request.includes('\0')) {
          return;
        }

        const target = file.path.resolve(file.path.dirname(file.filename), request);
        const parts = file.path.relative(file.root, target).split(file.path.sep);
        const destination = parts[0] === 'app' && parts.length >= 2 ? parts[1] : undefined;

        if (!destination || owner === destination) {
          return;
        }

        if (owner === 'shared') {
          if (parts.length > 2 || isDirectoryImport(target, request)) {
            context.report({ node: source, messageId: 'shared' });
          }

          return;
        }

        if (insideSubfolder(target, parts, request)) {
          context.report({ node: source, messageId: 'private', data: { area: destination } });
        }
      });
    },
  },
  'import-from-pixora': {
    meta: {
      ...metadata('import-from-pixora', {
        importPixora: 'Import PixiJS names from “pixora”. Keep PixiJS subpaths as written.',
      }),
      fixable: 'code',
    },
    create(context) {
      return moduleSources((node, source, specifier) => {
        if (specifier === 'pixi.js') {
          context.report({
            node: source,
            messageId: 'importPixora',
            fix: canReplaceWithPixora(node)
              ? (fixer) => fixer.replaceText(source, `${source.raw[0]}pixora${source.raw[0]}`)
              : undefined,
          });
        }
      });
    },
  },
  'file-names': {
    meta: metadata(
      'use-kebab-case',
      {
        case: 'Rename this file using kebab-case in each part of its name.',
        generic: 'Rename this file for the concept it contains.',
      },
      options({ genericNames: stringList }),
    ),
    create(context) {
      const file = sourceFile(context);

      if (!file) {
        return {};
      }

      const { genericNames = defaultGenericNames } = context.options[0] ?? {};
      const name = file.parts.at(-1);
      const segments = name.split('.').slice(0, -1);

      if (!segments.length || segments.some((segment) => !kebabName.test(segment))) {
        return reportFile(context, 'case');
      }

      return genericNames.includes(segments[0]) ? reportFile(context, 'generic') : {};
    },
  },
  'no-empty-update': {
    meta: metadata('skip-empty-update-hooks', {
      empty: 'Remove this empty onUpdate hook until it has work to do each frame.',
    }),
    create: emptyUpdate,
  },
};

function reportFile(context, messageId, data) {
  return {
    Program: () => context.report({ loc: { line: 1, column: 0 }, messageId, data }),
  };
}

/** @type {import('eslint').ESLint.Plugin & { configs: { recommended: import('eslint').Linter.Config[] } }} */
const plugin = { meta: { name: 'pixora' }, rules, configs: { recommended: [] } };

plugin.configs.recommended.push({
  name: 'pixora/recommended',
  files: [scriptGlob],
  plugins: { pixora: plugin },
  rules: Object.fromEntries(Object.keys(rules).map((name) => [`pixora/${name}`, 'error'])),
});

export default plugin;
