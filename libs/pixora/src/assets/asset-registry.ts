import { batch, computed, type ReadonlySignal, signal as writableSignal } from '@preact/signals-core';
import type { Spritesheet, Texture } from 'pixi.js';

import { runFrameStep } from '../app/report-frame-error.js';
import { InjectionToken } from '../di/injector.js';
import type { Scope } from '../reactive/scope.js';

import { type AssetSource, retainAsset } from './shared-assets.js';

declare const assetResult: unique symbol;

type Asset<T> = {
  readonly source: AssetSource;
  readonly [assetResult]?: T;
};

/** Declares the result type of a PixiJS loader, including loaders registered by extensions. */
export function asset<T>(source: AssetSource): Asset<T> {
  return { source };
}

/** App-local names for assets and bundles. Sources accept PixiJS unresolved asset options. */
export type AssetManifest = {
  readonly textures?: Readonly<Record<string, AssetSource>>;
  readonly spritesheets?: Readonly<Record<string, AssetSource>>;
  /** Web fonts. Set data.family and data.weights in the PixiJS asset options when needed. */
  readonly fonts?: Readonly<Record<string, AssetSource>>;
  readonly assets?: Readonly<Record<string, Asset<unknown>>>;
  readonly bundles?: Readonly<Record<string, readonly string[]>>;
};

type Keys<M, Section extends PropertyKey> = Section extends keyof M ? keyof NonNullable<M[Section]> & string : never;
type Key<M> = Keys<M, 'textures' | 'spritesheets' | 'fonts' | 'assets'>;

type Result<M, K> = AssetManifest extends M
  ? unknown
  : K extends Keys<M, 'textures'>
    ? Texture
    : K extends Keys<M, 'spritesheets'>
      ? Spritesheet
      : K extends Keys<M, 'fonts'>
        ? FontFace | FontFace[]
        : M extends { assets: Record<string, Asset<unknown>> }
          ? K extends keyof M['assets']
            ? M['assets'][K] extends Asset<infer T>
              ? T
              : unknown
            : unknown
          : unknown;

type Status = 'idle' | 'loading' | 'loaded' | 'aborted' | 'error';

/** Loads typed assets and retains them for the scene or app that owns this registry view. */
export type AssetRegistry<M extends AssetManifest = AssetManifest> = {
  /** Fraction of keys ready in the most recently started load or bundle request in this app. */
  readonly progress: ReadonlySignal<number>;
  /** Status of that same request, shared by all registry views in the app. */
  readonly status: ReadonlySignal<Status>;
  /** Whether this key is in the app manifest. */
  readonly has: (key: string) => boolean;
  /** Whether this view has successfully loaded and retained the key. */
  readonly isLoaded: (key: string) => boolean;
  /** Gets an asset retained by this view. Throws for unknown or unretained keys. */
  readonly get: <K extends Key<M>>(key: K) => Result<M, K>;
  /** Loads and retains one asset until the scene or app is disposed. */
  readonly load: <K extends Key<M>>(key: K, signal?: AbortSignal) => Promise<Result<M, K>>;
  /** Loads all keys in a bundle. Retains them when the whole bundle succeeds. */
  readonly loadBundle: (bundle: Keys<M, 'bundles'>, signal?: AbortSignal) => Promise<void>;
};

/** Injects the scene or app registry view. Use inject<AssetRegistry<typeof manifest>>(AssetRegistry) for typed keys. */
export const AssetRegistry = new InjectionToken<AssetRegistry>('Pixora asset registry');

type Lease = Awaited<ReturnType<typeof retainAsset>>;
type Retained = { lease: Lease; value: unknown };

function abortable<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();

  let abort!: () => void;
  const promise = new Promise<never>((_resolve, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });

  return Promise.race([promise, work()]).finally(() => signal.removeEventListener('abort', abort));
}

function readManifest(manifest: AssetManifest) {
  const sources = new Map<string, AssetSource>();
  const bundles = new Map<string, readonly string[]>();
  const custom = Object.entries(manifest.assets ?? {}).map(([key, definition]) => [key, definition.source] as const);

  for (const definitions of [manifest.textures, manifest.spritesheets, manifest.fonts, Object.fromEntries(custom)]) {
    for (const [key, source] of Object.entries(definitions ?? {})) {
      if (sources.has(key)) {
        throw new Error(`Duplicate Pixora asset key "${key}".`);
      }

      sources.set(key, source);
    }
  }

  for (const [name, keys] of Object.entries(manifest.bundles ?? {})) {
    for (const key of keys) {
      if (!sources.has(key)) {
        throw new Error(`Unknown Pixora asset key "${key}" in bundle "${name}".`);
      }
    }

    bundles.set(name, [...new Set(keys)]);
  }

  return { sources, bundles };
}

export function createAssetViews(manifest: AssetManifest) {
  const { sources, bundles } = readManifest(manifest);
  const progress = writableSignal(0);
  const status = writableSignal<Status>('idle');
  const progressView = computed(() => progress.value);
  const statusView = computed(() => status.value);
  let latest = 0;

  function publish(request: number, state: Status, fraction?: number): void {
    if (request !== latest) {
      return;
    }

    runFrameStep(() =>
      batch(() => {
        if (fraction !== undefined) {
          progress.value = fraction;
        }

        status.value = state;
      }),
    );
  }

  function getSource(key: string): AssetSource {
    const source = sources.get(key);

    if (source === undefined) {
      throw new Error(`Unknown Pixora asset key "${key}".`);
    }

    return source;
  }

  function createView(scope: Scope): AssetRegistry {
    const retained = new Map<string, Retained>();
    const lifetime = new AbortController();

    scope.onDestroy(() => {
      lifetime.abort();

      for (const { lease } of retained.values()) {
        lease.release();
      }

      retained.clear();
    });

    async function loadKeys(keys: readonly string[], abort?: AbortSignal): Promise<unknown[]> {
      const request = ++latest;
      const pending = new Map<string, Lease>();
      const operation = new AbortController();
      const signal = AbortSignal.any([lifetime.signal, operation.signal, ...(abort ? [abort] : [])]);
      let count = 0;

      publish(request, 'loading', 0);

      async function loadKey(key: string): Promise<unknown> {
        const existing = retained.get(key);

        if (existing) {
          publish(request, 'loading', ++count / keys.length);

          return existing.value;
        }

        const lease = await retainAsset(getSource(key), signal);

        if (signal.aborted) {
          lease.release();
          signal.throwIfAborted();
        }

        pending.set(key, lease);

        const value = await lease.ready;

        if (!signal.aborted) {
          publish(request, 'loading', ++count / keys.length);
        }

        return value;
      }

      try {
        const values = await abortable(async () => Promise.all(keys.map(loadKey)), signal);

        signal.throwIfAborted();
        keys.forEach((key, index) => {
          const lease = pending.get(key);

          if (!lease || retained.has(key)) {
            return;
          }

          retained.set(key, { lease, value: values[index] });
          pending.delete(key);
        });
        publish(request, 'loaded', 1);
        signal.throwIfAborted();

        return values;
      } catch (error) {
        publish(request, signal.aborted ? 'aborted' : 'error');

        throw error;
      } finally {
        operation.abort();

        for (const lease of pending.values()) {
          lease.release();
        }

        pending.clear();
      }
    }

    return {
      progress: progressView,
      status: statusView,
      has: (key) => sources.has(key),
      isLoaded: (key) => retained.has(key),
      get(key) {
        getSource(key);

        const record = retained.get(key);

        if (!record) {
          throw new Error(`Pixora asset key "${key}" has not been loaded in this scope.`);
        }

        return record.value;
      },
      async load(key, signal) {
        const [value] = await loadKeys([key], signal);

        return value;
      },
      async loadBundle(bundle, signal) {
        const keys = bundles.get(bundle);

        if (!keys) {
          throw new Error(`Unknown Pixora asset bundle "${bundle}".`);
        }

        await loadKeys(keys, signal);
      },
    };
  }

  return createView;
}
