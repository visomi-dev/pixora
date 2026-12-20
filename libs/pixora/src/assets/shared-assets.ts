import { Assets, path, type UnresolvedAsset } from 'pixi.js';

import { reportFrameError } from '../app/report-frame-error.js';

export type AssetSource = string | UnresolvedAsset;

type SharedAsset = {
  retain: () => Lease;
  references: number;
  unloading?: Promise<void>;
};

type Lease = {
  ready: Promise<unknown>;
  release: () => void;
};

// Pixi's loader caches by absolute URL, even when Pixora apps use different keys.
const shared = new Map<string, SharedAsset>();
let initialized: Promise<unknown> | undefined;
let nextAlias = 0;

function initialize(): Promise<unknown> {
  // Let Assets initialize its resolver and format preferences, respecting prior app configuration.
  return (initialized ??= Assets.load([]).catch((error: unknown) => {
    initialized = undefined;

    throw error;
  }));
}

function register(source: AssetSource): string {
  let alias: string;

  do {
    alias = `pixora-asset-${++nextAlias}`;
  } while (Assets.resolver.hasKey(alias));

  Assets.add(typeof source === 'string' ? { src: source, alias } : { ...source, alias });

  return alias;
}

function startLoad(url: string, alias: string): SharedAsset {
  const ready = Assets.load<unknown>(alias, { strategy: 'throw' }).then((value) => {
    if (value === undefined) {
      throw new Error(`PixiJS returned no asset for "${url}".`);
    }

    return value;
  });
  const entry: SharedAsset = { retain, references: 0 };

  shared.set(url, entry);

  function forget(): void {
    Assets.resolver.removeAlias(alias);
    shared.delete(url);
  }

  function unloadIfUnused(): void {
    if (entry.references === 0 && !entry.unloading) {
      entry.unloading = Assets.unload(alias).catch(reportFrameError).finally(forget);
    }
  }

  // Wait for loading to settle before touching Pixi's cache. Deferring release
  // also lets synchronous scene teardown finish destroying displays.
  void ready.then(unloadIfUnused, forget);

  function retain(): Lease {
    entry.references++;
    let released = false;

    return {
      ready,
      release() {
        if (released) {
          return;
        }

        released = true;
        entry.references--;
        void ready.then(unloadIfUnused, () => undefined);
      },
    };
  }

  return entry;
}

export async function retainAsset(source: AssetSource, signal: AbortSignal): Promise<Lease> {
  await initialize();

  signal.throwIfAborted();

  const alias = register(source);
  let adopted = false;

  try {
    const { src } = Assets.resolver.resolve(alias);

    if (!src) {
      throw new Error('PixiJS could not resolve a source for a Pixora asset.');
    }

    const url = path.toAbsolute(src);
    let entry = shared.get(url);

    while (entry?.unloading) {
      await entry.unloading;

      signal.throwIfAborted();
      entry = shared.get(url);
    }

    if (!entry) {
      entry = startLoad(url, alias);
      adopted = true;
    }

    return entry.retain();
  } finally {
    if (!adopted) {
      Assets.resolver.removeAlias(alias);
    }
  }
}
