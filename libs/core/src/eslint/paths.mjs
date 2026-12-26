import { statSync } from 'node:fs';
import { posix, win32 } from 'node:path';

export const scriptGlob = '**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}';

const implicitExtensions = ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.json'];

export function sourceFile(context) {
  const supplied = context.physicalFilename;

  if (supplied.startsWith('<')) {
    return undefined;
  }

  const path = /^(?:[a-z]:|\\)/i.test(context.cwd) || /^(?:[a-z]:|\\)/i.test(supplied) ? win32 : posix;
  const filename = path.resolve(context.cwd, path === win32 ? supplied : supplied.replaceAll('\\', '/'));
  const relative = path.relative(context.cwd, filename);
  const parts = relative.split(path.sep);
  const src = parts.indexOf('src');

  if (path.isAbsolute(relative) || parts[0] === '..' || src < 0 || src === parts.length - 1) {
    return undefined;
  }

  return {
    path,
    filename,
    root: path.resolve(context.cwd, ...parts.slice(0, src + 1)),
    parts: parts.slice(src + 1),
  };
}

export function area(parts) {
  return parts[0] === 'app' && parts.length > 2 ? parts[1] : undefined;
}

function stat(path) {
  try {
    return statSync(path, { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
}

export function isDirectoryImport(target, specifier) {
  return (
    /\/(?:\.{1,2})?$/.test(specifier) ||
    (stat(target)?.isDirectory() && implicitExtensions.every((extension) => !stat(target + extension)?.isFile()))
  );
}

export function insideSubfolder(target, parts, specifier) {
  return parts.length > 3 || (parts.length === 3 && isDirectoryImport(target, specifier));
}
