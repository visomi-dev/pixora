import { expect, expectTypeOf, test, vi } from 'vitest';

import { mountFixture, nextFrame } from '../../test/app-fixture';
import {
  ContainerObject,
  createApp,
  defineObject,
  defineScene,
  DestroyRef,
  effect,
  inject,
  input,
  onDestroy,
  onEnter,
  onExit,
  onInit,
  onPause,
  onPrepare,
  onResume,
  onUpdate,
  Scene,
} from '../index';

type Payload = { wave: number };
type Screens = { play: Payload; modal: undefined };

function deferred() {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((finish, fail) => {
    resolve = finish;
    reject = fail;
  });

  return { promise, resolve, reject };
}

test.each(['class', 'function'] as const)('runs the %s scene lifecycle with a typed payload', async (style) => {
  const order: string[] = [];
  const signals: AbortSignal[] = [];
  const gate = deferred();
  const app = await createApp<Screens>({ mount: mountFixture().mount });
  const error = new Error('notification failure');
  const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  const childType = defineObject(() => {
    onDestroy(() => order.push('child destroy'));

    return {};
  });

  class Service {
    constructor() {
      inject(DestroyRef).onDestroy(() => order.push('service destroy'));
    }
  }

  function setup(scene: Scene<Payload>) {
    expectTypeOf(scene.payload).toEqualTypeOf<Payload>();
    order.push(`construct ${scene.payload.wave}`);
    inject(Service);
    scene.scope.onDestroy(() => order.push('scene scope'));
    onInit(() => {
      scene.add(childType);
      order.push('init');
    });
    effect(() => {
      order.push('effect');
    });
    onPrepare(async (signal) => {
      expect(scene.display.parent).toBeNull();
      signals.push(signal);
      order.push('prepare start');

      await gate.promise;

      order.push('prepare finish');
    });
    onPrepare((signal) => {
      signals.push(signal);
      order.push('prepare second');
    });
    onEnter(() => {
      expect(scene.display.parent).not.toBeNull();
      expect(app.scenes.stack.value).toEqual(['play']);
      order.push('enter');

      throw error;
    });
    onEnter(() => order.push('enter second'));
    onPause(() => order.push('pause'));
    onResume(() => order.push('resume'));
    onUpdate(() => order.push('update'));
    onExit(() => {
      expect(signals[0].aborted).toBe(true);
      order.push('exit');
    });
    onDestroy(() => order.push('destroy first'));
    onDestroy(() => order.push('destroy second'));
  }

  class ClassScene extends Scene<Payload> {
    readonly registration = setup(this);

    override onInit() {
      order.push('class init');
    }

    override onPrepare(signal: AbortSignal) {
      signals.push(signal);
      order.push('class prepare');
    }

    override onEnter() {
      order.push('class enter');
    }

    override onPause() {
      order.push('class pause');
    }

    override onResume() {
      order.push('class resume');
    }

    override onUpdate() {
      order.push('class update');

      throw error;
    }

    override onExit() {
      order.push('class exit');
    }

    override onDestroy() {
      order.push('class destroy');
    }
  }

  const Functional = defineScene<Payload>((host) => {
    setup(host);
  });

  const checkTypes = () => {
    // @ts-expect-error A scene with a payload cannot register under a payload-free key.
    app.scenes.register('modal', Functional);
    const Narrow = defineScene<{ wave: 1 }>(() => undefined);

    // @ts-expect-error A scene with a narrower payload cannot register under a wider key.
    app.scenes.register('play', Narrow);
    // @ts-expect-error The key requires a payload.
    void app.scenes.goTo('play');
    // @ts-expect-error The key requires a typed payload.
    void app.scenes.push('play', { wave: 'first' });
  };

  expectTypeOf(checkTypes).toEqualTypeOf<() => void>();

  const classHook = (hook: string) => (style === 'class' ? [`class ${hook}`] : []);

  try {
    app.scenes.register('play', style === 'class' ? ClassScene : Functional, { providers: [Service] });
    app.scenes.register('modal', Scene);
    const entering = app.scenes.goTo('play', { wave: 4 });

    nextFrame(app);
    expect(order.splice(0)).toEqual([
      'construct 4',
      ...classHook('init'),
      'init',
      'effect',
      ...classHook('prepare'),
      'prepare start',
    ]);
    expect(app.scenes.stack.value).toEqual([]);
    gate.resolve();

    await vi.waitFor(() => expect(order).toContain('prepare second'));

    nextFrame(app);

    await entering;

    expect(new Set(signals).size).toBe(1);
    expect(order.splice(0)).toEqual([
      'prepare finish',
      'prepare second',
      ...classHook('enter'),
      'enter',
      'enter second',
      ...classHook('update'),
      'update',
    ]);
    expect(report).toHaveBeenCalledWith('Pixora frame error', error);
    report.mockClear();

    const pause = app.scenes.push('modal', undefined, { modal: true });

    nextFrame(app);

    await pause;

    expect(order.splice(0)).toEqual([...classHook('pause'), 'pause']);

    const resume = app.scenes.pop();

    nextFrame(app);

    await resume;

    expect(order.splice(0)).toEqual([...classHook('resume'), 'resume', ...classHook('update'), 'update']);

    app.destroy();
    expect(order).toEqual([
      ...classHook('exit'),
      'exit',
      'child destroy',
      'destroy second',
      'destroy first',
      ...classHook('destroy'),
      'scene scope',
      'service destroy',
    ]);
  } finally {
    app.destroy();
  }
});

test.each(['abort', 'failure'] as const)('stops later preparation and cleans up on %s', async (ending) => {
  const app = await createApp<{ waiting: undefined }>({ mount: mountFixture().mount });
  const next = vi.fn();
  const abort = vi.fn();
  const exit = vi.fn();
  const destroy = vi.fn();
  const cleanup = vi.fn();
  const error = new Error('prepare failed');
  const gate = deferred();

  const Waiting = defineScene((host) => {
    host.scope.onDestroy(cleanup);
    onInit(() => {
      host.add(ContainerObject);
    });
    onPrepare(async (signal) => {
      signal.addEventListener('abort', abort, { once: true });

      await gate.promise;
    });
    onPrepare(next);
    onExit(exit);
    onDestroy(destroy);
  });

  app.scenes.register('waiting', Waiting);
  const entering = app.scenes.goTo('waiting');
  const rejected = expect(entering).rejects.toThrow(ending === 'abort' ? /destroyed/ : error);

  try {
    nextFrame(app);

    if (ending === 'abort') {
      app.destroy();
      gate.resolve();
    } else {
      gate.reject(error);

      await Promise.resolve();

      await Promise.resolve();

      await Promise.resolve();

      nextFrame(app);
    }

    await rejected;

    expect(next).not.toHaveBeenCalled();
    expect(abort).toHaveBeenCalledOnce();
    expect(exit).not.toHaveBeenCalled();
    expect(destroy).toHaveBeenCalledOnce();
    expect(cleanup).toHaveBeenCalledOnce();
  } finally {
    app.destroy();
  }
});

test('rejects scene setup return values, async setup, and generated subclasses', async () => {
  type Invalid = 'async' | 'record' | 'subclass' | 'input';
  const app = await createApp<Record<Invalid, undefined>>({ mount: mountFixture().mount });
  const cleanup = vi.fn();

  // @ts-expect-error Async setup is disallowed.
  const Async = defineScene(async (host: Scene) => {
    host.scope.onDestroy(cleanup);

    await Promise.resolve();

    throw new Error('async continuation');
  });
  // @ts-expect-error Scene setup has no return record.
  const WithRecord = defineScene((host: Scene) => {
    host.scope.onDestroy(cleanup);

    return {};
  });

  const Final = defineScene(() => undefined);
  const Input = defineScene(() => {
    input(0);
  });

  class Subclass extends Final {}

  try {
    app.scenes.register('async', Async);
    app.scenes.register('record', WithRecord);
    app.scenes.register('subclass', Subclass);
    app.scenes.register('input', Input);

    for (const [key, message] of [
      ['async', /must be synchronous/],
      ['record', /must return undefined/],
      ['subclass', /cannot be subclassed/],
      ['input', /data through the payload/],
    ] as const) {
      const transition = app.scenes.goTo(key);

      nextFrame(app);

      await expect(transition).rejects.toThrow(message);
    }

    expect(cleanup).toHaveBeenCalledTimes(2);
    expect(app.scenes.stack.value).toEqual([]);
  } finally {
    app.destroy();
  }
});
