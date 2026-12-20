import { Assets, DOMAdapter, type Spritesheet, type Texture } from 'pixi.js';
import { beforeAll, expect, expectTypeOf, test, vi } from 'vitest';

import { mountFixture, nextFrame } from '../../test/app-fixture.js';
import { asset, type AssetManifest, AssetRegistry, createApp, inject, type Injector, Scene } from '../index.js';

const text = 'data:text/plain,hello';
const other = 'data:text/plain,world';
const manifest = {
  textures: { hero: 'hero.png' },
  spritesheets: { tiles: 'tiles.json' },
  fonts: { label: { src: 'label.woff2', data: { family: 'Fixture' } } },
  assets: { text: asset<string>(text), other: asset<string>(other) },
  bundles: { words: ['text', 'other', 'text'] },
} as const satisfies AssetManifest;

type Registry = AssetRegistry<typeof manifest>;

beforeAll(async () => {
  await Assets.init({ skipDetections: true });
});

function registryFor(app: { injector: Injector }): Registry {
  return app.injector.get<Registry>(AssetRegistry);
}

async function waitForUnload(src: string) {
  await vi.waitFor(() => expect(Assets.cache.has(src)).toBe(false));
}

test('declares typed assets and bundles, validates keys, and loads real PixiJS text assets', async () => {
  const app = await createApp({ mount: mountFixture().mount, assets: manifest });
  const registry = registryFor(app);
  const checkTypes = () => {
    expectTypeOf(registry.get('hero')).toEqualTypeOf<Texture>();
    expectTypeOf(registry.get('tiles')).toEqualTypeOf<Spritesheet>();
    expectTypeOf(registry.get('label')).toEqualTypeOf<FontFace | FontFace[]>();
    expectTypeOf(registry.get('text')).toEqualTypeOf<string>();
    // @ts-expect-error The manifest has no such asset.
    registry.get('missing');
    // @ts-expect-error The manifest has no such bundle.
    void registry.loadBundle('missing');
    // @ts-expect-error Progress is a read-only signal.
    registry.progress.value = 1;
  };

  expect(checkTypes).toBeTypeOf('function');
  expect(registry.has('text')).toBe(true);
  expect(registry.has('missing')).toBe(false);
  expect(registry.isLoaded('text')).toBe(false);
  expect(() => registry.get('text')).toThrow(/has not been loaded/);
  expect(() => app.injector.get<AssetRegistry>(AssetRegistry).get('missing')).toThrow(/Unknown Pixora asset key/);
  expect(registry.status.value).toBe('idle');

  const request = registry.loadBundle('words');

  expect(registry.status.value).toBe('loading');
  expect(registry.progress.value).toBe(0);

  await request;

  expect(registry.status.value).toBe('loaded');
  expect(registry.progress.value).toBe(1);
  expect(registry.isLoaded('text')).toBe(true);
  expect(registry.get('text')).toBe('hello');
  expect(registry.get('other')).toBe('world');
  expect(Assets.get(text)).toBe('hello');
  app.destroy();

  await waitForUnload(text);

  await waitForUnload(other);
});

test('shares a pending load across apps and only releases it after both apps are destroyed', async () => {
  let finish!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetch = vi.spyOn(DOMAdapter.get(), 'fetch').mockReturnValueOnce(response);
  const first = await createApp({ mount: mountFixture().mount, assets: manifest });
  const second = await createApp({
    mount: mountFixture().mount,
    assets: {
      assets: { renamed: asset<string>(text) },
    },
  });
  const a = registryFor(first).load('text');
  const b = second.injector.get<AssetRegistry>(AssetRegistry).load('renamed');

  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());

  finish(new Response('hello'));

  await expect(Promise.all([a, b])).resolves.toEqual(['hello', 'hello']);

  expect(fetch).toHaveBeenCalledOnce();
  first.destroy();
  expect(Assets.get(text)).toBe('hello');
  second.destroy();

  await waitForUnload(text);
});

test('keeps the same asset across scene preparation, replacement, and simultaneous scene views', async () => {
  const fetch = vi.spyOn(DOMAdapter.get(), 'fetch');
  const app = await createApp<{ a: undefined; b: undefined; empty: undefined }>({
    mount: mountFixture().mount,
    assets: manifest,
  });
  const views: Registry[] = [];

  class Words extends Scene {
    readonly assets = inject<Registry>(AssetRegistry);

    override async onPrepare(signal: AbortSignal) {
      views.push(this.assets);

      await this.assets.load('text', signal);
    }

    override onExit() {
      expect(this.assets.get('text')).toBe('hello');
    }
  }

  app.scenes.register('a', Words);
  app.scenes.register('b', Words);
  app.scenes.register('empty', Scene);

  for (const transition of [app.scenes.goTo('a'), app.scenes.goTo('b')]) {
    nextFrame(app);

    await vi.waitFor(() => expect(app.injector.get<AssetRegistry>(AssetRegistry).status.value).toBe('loaded'));

    nextFrame(app);

    await transition;
  }

  expect(views[0]).not.toBe(views[1]);
  expect(views[0].isLoaded('text')).toBe(false);
  expect(views[1].isLoaded('text')).toBe(true);
  expect(fetch).toHaveBeenCalledOnce();

  const empty = app.scenes.goTo('empty');

  nextFrame(app);

  await empty;

  await waitForUnload(text);

  app.destroy();
});

test('aborts one waiter promptly without aborting a shared Pixi load', async () => {
  let finish!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetch = vi.spyOn(DOMAdapter.get(), 'fetch').mockReturnValueOnce(response);
  const first = await createApp({ mount: mountFixture().mount, assets: manifest });
  const second = await createApp({ mount: mountFixture().mount, assets: manifest });
  const controller = new AbortController();
  const a = registryFor(first);
  const b = registryFor(second);
  const cancelled = a.load('text', controller.signal);
  const active = b.load('text');

  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());

  controller.abort();

  await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });

  expect(a.status.value).toBe('aborted');
  expect(a.isLoaded('text')).toBe(false);
  finish(new Response('hello'));

  await expect(active).resolves.toBe('hello');

  first.destroy();
  second.destroy();

  await waitForUnload(text);
});

test('app destruction aborts preparation and unloads a late asset after its final claimant leaves', async () => {
  let finish!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetch = vi.spyOn(DOMAdapter.get(), 'fetch').mockReturnValueOnce(response);
  const unload = vi.spyOn(Assets, 'unload');
  const app = await createApp<{ prepare: undefined }>({ mount: mountFixture().mount, assets: manifest });
  let loading!: Promise<string>;

  class Prepare extends Scene {
    readonly assets = inject<Registry>(AssetRegistry);

    override async onPrepare(signal: AbortSignal) {
      loading = this.assets.load('text', signal);

      await loading;
    }
  }

  app.scenes.register('prepare', Prepare);

  const transition = app.scenes.goTo('prepare');

  nextFrame(app);

  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());

  app.destroy();

  await expect(transition).rejects.toThrow(/destroyed/);

  await expect(loading).rejects.toMatchObject({ name: 'AbortError' });

  finish(new Response('hello'));

  await vi.waitFor(() => expect(unload).toHaveBeenCalledOnce());

  await waitForUnload(text);
});

test('recovers from load failure, rolls back a failed bundle, and waits for a running unload before reloading', async () => {
  const fetch = vi.spyOn(DOMAdapter.get(), 'fetch');
  const cause = new Error('fixture failure');

  fetch.mockRejectedValueOnce(cause);

  const app = await createApp({ mount: mountFixture().mount, assets: manifest });
  const registry = registryFor(app);

  await expect(registry.loadBundle('words')).rejects.toThrow(/fixture failure/);

  expect(registry.status.value).toBe('error');
  expect(registry.isLoaded('other')).toBe(false);

  await waitForUnload(other);

  await expect(registry.load('text')).resolves.toBe('hello');

  const unload = Assets.unload.bind(Assets);
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const pause = vi.spyOn(Assets, 'unload').mockImplementationOnce(async (source) => {
    await gate;

    await unload(source);
  });

  app.destroy();

  await vi.waitFor(() => expect(pause).toHaveBeenCalledOnce());

  const next = await createApp({ mount: mountFixture().mount, assets: manifest });
  const loaded = registryFor(next).load('text');

  expect(registryFor(next).status.value).toBe('loading');
  expect(fetch).toHaveBeenCalledTimes(3);
  finish();

  await expect(loaded).resolves.toBe('hello');

  expect(fetch).toHaveBeenCalledTimes(4);
  next.destroy();

  await waitForUnload(text);
});

test('deduplicates concurrent scene requests and publishes partial bundle progress to the active scene', async () => {
  let finish!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetch = vi.spyOn(DOMAdapter.get(), 'fetch').mockReturnValueOnce(response);
  const app = await createApp<{ base: undefined; overlay: undefined }>({
    mount: mountFixture().mount,
    assets: manifest,
  });
  let loading!: Promise<string>;
  let base!: Registry;

  class Base extends Scene {
    readonly assets = inject<Registry>(AssetRegistry);

    override onEnter() {
      base = this.assets;
      loading = base.load('text');
    }
  }

  class Overlay extends Scene {
    readonly assets = inject<Registry>(AssetRegistry);

    override async onPrepare(signal: AbortSignal) {
      await this.assets.loadBundle('words', signal);
    }
  }

  app.scenes.register('base', Base);
  app.scenes.register('overlay', Overlay);

  const entered = app.scenes.goTo('base');

  nextFrame(app);

  await entered;

  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());

  const opening = app.scenes.push('overlay');

  nextFrame(app);

  await vi.waitFor(() => expect(base.progress.value).toBe(0.5));

  expect(base.status.value).toBe('loading');
  expect(fetch.mock.calls.map(([src]) => src)).toEqual([text, other]);
  finish(new Response('hello'));

  await expect(loading).resolves.toBe('hello');

  await vi.waitFor(() => expect(base.status.value).toBe('loaded'));

  nextFrame(app);

  await opening;

  const closing = app.scenes.pop();

  nextFrame(app);

  await closing;

  expect(base.get('text')).toBe('hello');

  app.destroy();

  await waitForUnload(text);

  await waitForUnload(other);
});
