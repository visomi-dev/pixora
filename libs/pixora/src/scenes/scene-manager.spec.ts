import { expect, test, vi } from 'vitest';

import { mountFixture, nextFrame, pixiCalls, rootOf } from '../../test/app-fixture.js';
import {
  AppTicker,
  ContainerObject,
  createApp,
  DestroyRef,
  inject,
  InjectionToken,
  Scene,
  SceneManager,
  Viewport,
} from '../index.js';

test('constructs scene classes and factories in context with typed payloads and scene-owned providers', async () => {
  type Scenes = { menu: undefined; play: { startX: number }; maybe: number | undefined };
  const { mount } = mountFixture();
  const log: string[] = [];
  const label = new InjectionToken<string>('label');

  class AppService {
    constructor() {
      inject(DestroyRef).onDestroy(() => log.push('app service'));
    }
  }

  class SceneService {
    readonly label = inject(label);
    readonly app = inject(AppService);

    constructor() {
      inject(DestroyRef).onDestroy(() => log.push('scene service'));
    }
  }

  class Player extends ContainerObject {
    readonly service = inject(SceneService);
    readonly viewport = inject(Viewport);

    override onDestroy() {
      log.push('player');
    }
  }

  class Play extends Scene<Scenes['play']> {
    readonly service = inject(SceneService);
    readonly ticker = inject(AppTicker);
    readonly manager = inject<SceneManager<Scenes>>(SceneManager);

    override onInit() {
      const player = this.add(Player, { inputs: { x: this.payload.startX } });

      expect(this.service).toBe(player.service);
      expect(this.service.label).toBe('scene');
      expect(player.viewport).toBe(app.viewport);
      expect(this.ticker).toBe(app.pixi.ticker);
      expect(this.manager).toBe(app.scenes);
    }

    override onExit() {
      log.push('exit');
    }

    override onDestroy() {
      log.push('play');
    }
  }

  const app = await createApp<Scenes>({
    mount,
    providers: [AppService, { provide: label, useValue: 'app' }],
  });

  app.scenes.register('menu', () => new Scene());
  app.scenes.register('play', Play, { providers: [SceneService, { provide: label, useValue: 'scene' }] });
  expect(() => app.scenes.register('menu', Scene)).toThrow(/already registered/);

  class Narrow extends Scene<{ startX: 0 }> {}

  const checkTypes = (key: 'menu' | 'play') => {
    // @ts-expect-error play requires a payload.
    void app.scenes.goTo('play');
    // @ts-expect-error A union that includes undefined still requires an argument.
    void app.scenes.goTo('maybe');
    // @ts-expect-error Only registered payload-map keys are accepted.
    void app.scenes.goTo('other');
    // @ts-expect-error Payload must match the key.
    void app.scenes.push('menu', { startX: 5 });
    // @ts-expect-error A union key must be narrowed to match its payload.
    void app.scenes.goTo(key, { startX: 3 });
    // @ts-expect-error The class must accept this key's payload.
    app.scenes.register('menu', Play);
    // @ts-expect-error The class must accept the entire payload type.
    app.scenes.register('play', Narrow);
    // @ts-expect-error Scene stack is read-only.
    app.scenes.stack.value.push('menu');
  };

  expect(checkTypes).toBeTypeOf('function');

  const transition = app.scenes.goTo('play', { startX: 42 });

  nextFrame(app);

  await transition;

  expect(rootOf(app).children[0].children[0].x).toBe(42);

  const menu = app.scenes.goTo('menu');

  nextFrame(app);

  await menu;

  expect(log).toEqual(['exit', 'player', 'play', 'scene service']);
  expect(app.injector.get(label)).toBe('app');
  app.destroy();
  expect(log).toEqual(['exit', 'player', 'play', 'scene service', 'app service']);
});

test('pauses only scenes below the topmost modal, resumes them on pop, and exits top to bottom on replacement', async () => {
  const { mount } = mountFixture();
  const app = await createApp<{ base: undefined; modal: undefined; top: undefined; next: undefined }>({ mount });
  const calls: string[] = [];

  class Layer extends Scene {
    constructor(private readonly name: string) {
      super();
    }

    override onEnter() {
      calls.push(`enter ${this.name}`);
    }

    override onPause() {
      calls.push(`pause ${this.name}`);
    }

    override onResume() {
      calls.push(`resume ${this.name}`);
    }

    override onUpdate() {
      calls.push(`update ${this.name}`);
    }

    override onExit() {
      calls.push(`exit ${this.name}`);
    }
  }

  app.scenes.register('base', () => new Layer('base'));
  app.scenes.register('modal', () => new Layer('modal'));
  app.scenes.register('top', () => new Layer('top'));
  app.scenes.register('next', () => new Layer('next'));

  for (const transition of [
    app.scenes.goTo('base'),
    app.scenes.push('modal', undefined, { modal: true }),
    app.scenes.push('top'),
  ]) {
    nextFrame(app);

    await transition;
  }

  expect(app.scenes.stack.value).toEqual(['base', 'modal', 'top']);
  expect(rootOf(app).children.map((scene) => scene.visible)).toEqual([true, true, true]);
  expect(calls).toEqual([
    'enter base',
    'update base',
    'pause base',
    'enter modal',
    'update modal',
    'enter top',
    'update modal',
    'update top',
  ]);

  calls.length = 0;

  const popTop = app.scenes.pop();
  const popModal = app.scenes.pop();

  nextFrame(app);

  await popTop;

  nextFrame(app);

  await popModal;

  expect(calls).toEqual(['exit top', 'update modal', 'exit modal', 'resume base', 'update base']);

  calls.length = 0;

  for (const transition of [
    app.scenes.push('modal', undefined, { modal: true }),
    app.scenes.push('top', undefined, { modal: true }),
    app.scenes.goTo('next'),
  ]) {
    nextFrame(app);

    await transition;
  }

  expect(calls.slice(-5)).toEqual(['exit top', 'exit modal', 'exit base', 'enter next', 'update next']);
  expect(calls).toContain('pause modal');
  expect(app.scenes.stack.value).toEqual(['next']);
  app.destroy();
});

test('serializes navigation requested from onInit, onUpdate and consecutive calls', async () => {
  type Scenes = { first: undefined; second: undefined; third: undefined; last: undefined };
  const { mount } = mountFixture();
  const app = await createApp<Scenes>({ mount });
  const nested: Promise<void>[] = [];
  const seen: string[][] = [];

  class First extends Scene {
    readonly scenes = inject<SceneManager<Scenes>>(SceneManager);

    override onInit() {
      nested.push(this.scenes.goTo('third'));
    }

    override onUpdate() {
      nested.push(this.scenes.goTo('last'));
    }
  }

  app.scenes.register('first', First);
  app.scenes.register('second', Scene);
  app.scenes.register('third', Scene);
  app.scenes.register('last', Scene);
  pixiCalls.render.mockImplementation(() => seen.push([...app.scenes.stack.value]));

  const first = app.scenes.goTo('first');
  const second = app.scenes.goTo('second');

  expect(app.scenes.stack.value).toEqual([]);
  nextFrame(app);

  await first;

  nextFrame(app);

  await second;

  nextFrame(app);
  nextFrame(app);

  await Promise.all(nested);

  expect(seen).toEqual([['first'], ['second'], ['third'], ['last']]);
  app.destroy();
});

test.each(['resolve', 'reject'] as const)(
  'waits for async preparation to %s before changing scenes',
  async (outcome) => {
    const { mount } = mountFixture();
    const app = await createApp<{ base: undefined; next: undefined }>({ mount });
    const update = vi.fn();
    const enter = vi.fn();
    const exit = vi.fn();
    const destroy = vi.fn();
    const failure = new Error('loading failed');
    let finish!: () => void;

    class Base extends Scene {
      override onUpdate() {
        update();
      }
    }

    class Next extends Scene {
      override onPrepare() {
        return new Promise<void>((resolve, reject) => {
          finish = outcome === 'resolve' ? resolve : () => reject(failure);
        });
      }

      override onEnter() {
        enter();
      }

      override onExit() {
        exit();
      }

      override onDestroy() {
        destroy();
      }
    }

    app.scenes.register('base', Base);
    app.scenes.register('next', Next);

    const first = app.scenes.goTo('base');

    nextFrame(app);

    await first;

    const transition = app.scenes.goTo('next');
    const settled =
      outcome === 'resolve' ? expect(transition).resolves.toBeUndefined() : expect(transition).rejects.toBe(failure);

    nextFrame(app);
    expect(update).toHaveBeenCalledTimes(2);
    expect(app.scenes.stack.value).toEqual(['base']);
    finish();

    await Promise.resolve();

    expect(app.scenes.stack.value).toEqual(['base']);
    nextFrame(app);

    await settled;

    expect(app.scenes.stack.value).toEqual(outcome === 'resolve' ? ['next'] : ['base']);
    expect(enter).toHaveBeenCalledTimes(Number(outcome === 'resolve'));
    expect(destroy).toHaveBeenCalledTimes(Number(outcome === 'reject'));
    expect(exit).not.toHaveBeenCalled();
    app.destroy();
  },
);

test('destroy aborts preparation and rejects pending and queued transitions even if the hook settles later', async () => {
  const { mount } = mountFixture();
  const app = await createApp<{ waiting: undefined; unused: undefined }>({ mount });
  const destroyed = vi.fn();
  const entered = vi.fn();
  let signalFromHook: AbortSignal | undefined;
  let fail!: (error: Error) => void;

  class Waiting extends Scene {
    override onPrepare(abort: AbortSignal) {
      signalFromHook = abort;

      return new Promise<void>((_resolve, reject) => {
        fail = reject;
      });
    }

    override onEnter() {
      entered();
    }

    override onDestroy() {
      destroyed();
    }
  }

  app.scenes.register('waiting', Waiting);

  const waiting = app.scenes.goTo('waiting');
  const queued = app.scenes.goTo('unused');
  const settled = Promise.allSettled([waiting, queued]);

  nextFrame(app);
  expect(signalFromHook?.aborted).toBe(false);
  app.destroy();
  expect(signalFromHook?.aborted).toBe(true);
  expect(destroyed).toHaveBeenCalledOnce();

  fail(new Error('late result'));

  const results = await settled;

  expect(results).toEqual([
    { status: 'rejected', reason: expect.objectContaining({ message: expect.stringMatching(/destroyed/) }) },
    { status: 'rejected', reason: expect.objectContaining({ message: expect.stringMatching(/destroyed/) }) },
  ]);

  await expect(app.scenes.pop()).rejects.toThrow(/destroyed/);

  expect(app.scenes.stack.value).toEqual([]);
  expect(entered).not.toHaveBeenCalled();
});

test('finishes teardown if onInit destroys the app during scene construction', async () => {
  const { mount } = mountFixture();
  const app = await createApp<{ closing: undefined }>({ mount });
  const cleanup = vi.fn();

  class Closing extends Scene {
    override onInit() {
      this.scope.onDestroy(cleanup);
      app.destroy();
    }
  }

  app.scenes.register('closing', Closing);

  const settled = expect(app.scenes.goTo('closing')).rejects.toThrow(/destroyed/);

  nextFrame(app);

  await settled;

  expect(cleanup).toHaveBeenCalledOnce();
  expect(pixiCalls.render).not.toHaveBeenCalled();
  expect(pixiCalls.destroy).toHaveBeenCalledOnce();
});
