import { type Container, EventBoundary, FederatedPointerEvent, type Sprite } from 'pixi.js';
import { expect, expectTypeOf, test, vi } from 'vitest';

import { mountFixture, nextFrame, pixiCalls } from '../../test/app-fixture';
import {
  type App,
  ContainerObject,
  createApp,
  defineObject,
  defineScene,
  type GameObject,
  DestroyRef,
  effect,
  inject,
  InjectionToken,
  injectPointer,
  input,
  Layout,
  onDestroy,
  onEnter,
  onExit,
  onInit,
  onPause,
  onPrepare,
  onResume,
  onUpdate,
  Scene,
  Scope,
  signal,
  SpriteObject,
  tween,
} from '../index';

async function play(run: (host: Scene, app: App<{ play: undefined }>) => void) {
  const app = await createApp<{ play: undefined }>({ mount: mountFixture().mount });

  try {
    app.scenes.register(
      'play',
      defineScene((host) => {
        onInit(() => run(host, app));
      }),
    );

    const entered = app.scenes.goTo('play');

    nextFrame(app);

    await entered;
  } finally {
    app.destroy();
  }
}

test.each(['class', 'function'] as const)('runs shared object behavior with a %s parent', async (style) => {
  const order: string[] = [];
  const token = new InjectionToken<number>('default distance');
  const source = signal(10);
  const tapped = vi.fn();
  const dtSeen = vi.fn();

  function connect(host: ContainerObject) {
    const pointer = injectPointer();
    const distance = input.required<number>();
    const offset = input(inject(token));
    const position = signal(0);

    host.scope.onDestroy(() => order.push('scope'));
    host.display.on('destroyed', () => order.push('display'));
    pointer.onTap(tapped);
    expect(() => distance.value).toThrow(/before inputs are connected/);

    const motion = tween(position, { to: 32, durationMs: 32 });

    onInit(() => {
      expect(host.display.parent).toBeNull();
      expect(host.display.x).toBe(0);
      expect(() => onInit(() => undefined)).toThrow(/active object construction/);
      expect(() => inject(token)).toThrow();
      order.push(`init ${distance.value + offset.value}`);
    });
    onUpdate((dt) => {
      dtSeen(dt);
      order.push(`update ${position.value}`);
    });
    onDestroy(() => order.push('destroy first'));
    onDestroy(() => order.push('destroy last'));
    effect(() => {
      order.push(`effect ${distance.value}`);
    });

    return { distance, offset, motion };
  }

  class ClassChild extends ContainerObject {
    readonly bindings = connect(this);
    readonly distance = this.bindings.distance;
    readonly offset = this.bindings.offset;
    readonly motion = this.bindings.motion;
  }

  const FunctionChild = defineObject((host) => connect(host));
  const Child = style === 'class' ? FunctionChild : ClassChild;

  function init(host: Scene) {
    // @ts-expect-error Required input.
    expect(() => host.add(Child)).toThrow(/Missing required Pixora input "distance"/);
    // @ts-expect-error Unknown input.
    expect(() => host.add(Child, { inputs: { distance: 1, typo: true } })).toThrow(/Unknown Pixora input "typo"/);
    expect(order.splice(0)).toEqual(['scope', 'display', 'scope', 'display']);
    const child = host.add(Child, { inputs: { x: source, distance: source, offset: 3 } });

    expect(order).toEqual(['init 13', 'effect 10']);
    order.push('attached');
    const set = injectLayout.root(host);
    const item = set.add(child, { width: 20, height: 20, offset: { x: 40 } });

    return { child, item };
  }

  let active!: ReturnType<typeof init>;
  let injectLayout!: Layout;
  const makeInit = (host: Scene) => () => {
    active = init(host);
  };

  class ClassParent extends Scene {
    constructor() {
      super();
      injectLayout = inject(Layout);
      onInit(makeInit(this));
      onUpdate(() => order.push('parent'));
    }
  }

  const FunctionParent = defineScene((host) => {
    injectLayout = inject(Layout);
    onInit(makeInit(host));
    onUpdate(() => order.push('parent'));
  });

  const app = await createApp<{ play: undefined }>({ mount: mountFixture().mount });

  try {
    app.scenes.register('play', style === 'class' ? ClassParent : FunctionParent, {
      providers: [{ provide: token, useValue: 5 }],
    });
    const entered = app.scenes.goTo('play');

    nextFrame(app);

    await entered;

    const { child, item } = active;

    expect(order).toEqual(['init 13', 'effect 10', 'attached', 'parent', 'update 16']);
    expect(dtSeen).toHaveBeenLastCalledWith(16);
    expect(child.display.x).toBe(10);
    expect(child.offset.value).toBe(3);
    expect(item.rect?.x).toBe(40);

    source.value = 12;
    pixiCalls.render.mockImplementation(() => {
      expect(child.display.x).toBe(12);
      expect(item.rect?.x).toBe(40);
    });

    const boundary = new EventBoundary(app.pixi.stage);

    for (const type of ['pointerdown', 'pointerup']) {
      const event = new FederatedPointerEvent(boundary);

      Object.assign(event, { type, pointerId: 1, pointerType: 'mouse', button: 0 });
      event.global.set(52, 0);
      child.display.emit(type, event);
    }

    expect(tapped).not.toHaveBeenCalled();
    nextFrame(app);

    expect(tapped).toHaveBeenCalledOnce();
    expect(order.slice(-3)).toEqual(['effect 12', 'parent', 'update 32']);

    await expect(child.motion.finished).resolves.toBe('completed');

    app.destroy();
    expect(order.slice(-4)).toEqual(['destroy last', 'destroy first', 'scope', 'display']);
    source.value = 20;
    expect(child.distance.value).toBe(12);
  } finally {
    app.destroy();
  }
});

test('installs named members and audited replacement inputs with their effective types', async () => {
  const key = Symbol('size');
  const plain = { name: 'plain' };
  const source = signal<4>(4);

  class Base extends SpriteObject {
    readonly settings = input.required<typeof plain>();

    override onInit() {
      expect(this.x.value).toBe(4);
    }
  }

  const Marker = defineObject(Base, (host) => {
    expectTypeOf(host.display).toEqualTypeOf<Sprite>();
    const x = input.required<4>();
    const size = input(2);

    return {
      x,
      [key]: size,
      get label() {
        return 'marker';
      },
    };
  });

  let renderedX: number | undefined;

  await play((host) => {
    const child = host.add(Marker, { inputs: { x: source, settings: plain, [key]: 3 } });

    expectTypeOf(child.x.value).toEqualTypeOf<4>();
    expectTypeOf(child.display).toEqualTypeOf<Sprite>();
    expect(child.x.value).toBe(4);
    expect(child.settings.value).toBe(plain);
    expect(child[key].value).toBe(3);
    expect(Object.getOwnPropertyDescriptor(child, 'label')?.value).toBe('marker');
    expect(child).toBeInstanceOf(Base);
    pixiCalls.render.mockImplementation(() => {
      renderedX = child.display.x;
    });

    const checkTypes = () => {
      // @ts-expect-error Replaced x is now required.
      host.add(Marker, { inputs: { settings: plain } });
      // @ts-expect-error Inherited settings still required.
      host.add(Marker, { inputs: { x: 4 } });
      // @ts-expect-error Replaced x now accepts only 4.
      host.add(Marker, { inputs: { x: 5, settings: plain } });
      // @ts-expect-error Replaced x rejects wider signals.
      host.add(Marker, { inputs: { x: signal(4), settings: plain } });
      const values = { x: source, settings: plain, label: 'other' };

      // @ts-expect-error Public members that are not inputs cannot be passed.
      host.add(Marker, { inputs: values });
    };

    expectTypeOf(checkTypes).toEqualTypeOf<() => void>();
  });

  expect(renderedX).toBe(4);
});

test('rejects invalid members and releases the partially constructed objects', async () => {
  const cleanup = vi.fn();
  const displays: Container[] = [];
  const init = vi.fn();
  const destroyed = vi.fn();

  const observe = (host: ContainerObject) => {
    displays.push(host.display);
    inject(DestroyRef).onDestroy(cleanup);
    onInit(init);
    onDestroy(destroyed);
  };

  const Omitted = defineObject((host) => {
    observe(host);
    input(3);

    return {};
  });
  const Aliased = defineObject((host) => {
    observe(host);
    const value = input(3);

    return { value, alias: value };
  });
  const Renamed = defineObject((host) => {
    observe(host);

    return { alias: host.x };
  });
  // @ts-expect-error Object setup is synchronous.
  const Async = defineObject(async (host: ContainerObject) => {
    observe(host);

    await Promise.resolve();

    onInit(init);

    return {};
  });
  // @ts-expect-error Arrays are not setup records.
  const InvalidArray = defineObject(() => []);
  const NonRecord = defineObject((host) => {
    observe(host);

    return new (class RecordLike {})();
  });
  // @ts-expect-error Reserved lifecycle name.
  const Hook = defineObject((host: ContainerObject) => {
    observe(host);

    return { onEnter: init };
  });
  // @ts-expect-error Existing public runtime member.
  const Public = defineObject((host: ContainerObject) => {
    observe(host);

    return { add: init };
  });
  // @ts-expect-error Protected runtime member.
  const Protected = defineObject((host: ContainerObject) => {
    observe(host);

    return { childDisplay: host.display };
  });
  // @ts-expect-error Replacement must be a signal.
  const Plain = defineObject((host: ContainerObject) => {
    observe(host);

    return { x: 2 };
  });
  // @ts-expect-error Replacement must fit the original signal type.
  const Incompatible = () => defineObject(() => ({ x: input('position') }));
  // @ts-expect-error The sprite constructor binds the original anchor.
  const Anchor = defineObject(SpriteObject, (host: SpriteObject) => {
    observe(host);

    return { anchor: input(0.5) };
  });

  class Custom extends ContainerObject {
    private readonly detail = inject(DestroyRef);

    constructor() {
      super();
      this.detail.onDestroy(cleanup);
    }
  }

  const Private = defineObject(Custom, () => ({ detail: 1 }));

  class Overridden extends ContainerObject {
    override readonly x = input(7);
  }

  const Unapproved = defineObject(Overridden, () => ({ x: input(8) }));

  class Subclass extends Omitted {}

  await play((host) => {
    expectTypeOf(Incompatible).toBeFunction();
    expect(() => host.add(Omitted)).toThrow(/exactly one returned key/);
    expect(() => host.add(Aliased)).toThrow(/exactly one returned key/);
    expect(() => host.add(Renamed)).toThrow(/original names/);
    expect(() => host.add(Async)).toThrow(/must be synchronous/);
    expect(() => host.add(InvalidArray, { inputs: {} })).toThrow(/must return a record/);
    expect(() => host.add(NonRecord)).toThrow(/must return a record/);
    expect(() => host.add(Hook)).toThrow(/collides/);
    expect(() => host.add(Public)).toThrow(/collides/);
    expect(() => host.add(Protected)).toThrow(/collides/);
    expect(() => host.add(Plain)).toThrow(/collides/);
    expect(() => host.add(Anchor)).toThrow(/collides/);
    expect(() => host.add(Private)).toThrow(/collides/);
    expect(() => host.add(Unapproved)).toThrow(/collides/);
    expect(() => host.add(Subclass)).toThrow(/cannot be subclassed/);
    expect(host.children).toEqual([]);
    expect(init).not.toHaveBeenCalled();
    expect(destroyed).not.toHaveBeenCalled();
    expect(cleanup).toHaveBeenCalledTimes(displays.length + 1);
    expect(displays.every((display) => display.destroyed)).toBe(true);
  });
});

test.each([onEnter, onExit, onPause, onPrepare, onResume])('rejects %s on ordinary objects', async (register) => {
  class Classified extends ContainerObject {
    constructor() {
      super();
      register(() => undefined);
    }
  }

  const Functional = defineObject(() => {
    register(() => undefined);

    return {};
  });

  await play((host) => {
    expect(() => host.add(Classified)).toThrow(/only be registered on a scene/);
    expect(() => host.add(Functional)).toThrow(/only be registered on a scene/);
  });
});

test.each([onInit, onUpdate, onDestroy, onPrepare, onEnter, onExit, onPause, onResume])(
  'rejects %s outside construction even in a scope',
  (register) => {
    const scope = new Scope();

    expect(() => scope.run(() => register(() => undefined))).toThrow(/active object construction/);
    scope.dispose();
  },
);

test.each(['class', 'function'] as const)('cleans up after a %s initialization fails', async (style) => {
  const error = new Error('broken initialization');
  const order: string[] = [];

  class Child extends ContainerObject {
    override onDestroy() {
      order.push('child');
    }
  }

  function setup(host: ContainerObject) {
    host.scope.onDestroy(() => order.push('cleanup'));
    host.display.on('destroyed', () => order.push('display'));
    onInit(() => {
      host.add(Child);

      throw error;
    });
    onInit(() => order.push('later init'));
    onDestroy(() => order.push('destroy'));
    effect(() => {
      order.push('effect');
    });
  }

  class ClassObject extends ContainerObject {
    constructor() {
      super();
      setup(this);
    }
  }

  const Functional = defineObject((host) => {
    setup(host);

    return {};
  });

  await play((host) => {
    expect(() => host.add(style === 'class' ? ClassObject : Functional)).toThrow(error);
    expect(host.children).toEqual([]);
    expect(order).toEqual(['child', 'cleanup', 'display']);
  });
});

test('runs remaining destroy hooks and disposes the display even when hooks throw', async () => {
  const order: string[] = [];
  const errors = [new Error('registration'), new Error('method')];

  class Base extends ContainerObject {
    override onDestroy() {
      order.push('class');

      throw errors[1];
    }
  }

  const Child = defineObject(Base, (host) => {
    host.scope.onDestroy(() => order.push('scope'));
    onDestroy(() => order.push('first'));
    onDestroy(() => {
      order.push('second');

      throw errors[0];
    });

    return {};
  });

  await play((host) => {
    const child = host.add(Child);
    const destroy = () => child.destroy();

    expect(destroy).toThrow(AggregateError);
    expect(order).toEqual(['second', 'first', 'class', 'scope']);
    expect(child.display.destroyed).toBe(true);
    expect(host.children).toEqual([]);
  });
});

test('keeps class hook methods intact and rejects promise-returning registrations', async () => {
  const classInit = vi.fn<() => void>();

  class Base extends ContainerObject {
    override readonly onInit = classInit;
  }

  const Child = defineObject(Base, () => {
    onInit(() => {
      // @ts-expect-error Registered update callbacks must be synchronous.
      expect(() => onUpdate(async () => undefined)).toThrow(/active object construction/);
    });

    return {};
  });

  const Async = defineObject(() => {
    // @ts-expect-error Registered init callbacks must be synchronous.
    onInit(async () => undefined);

    return {};
  });

  await play((host) => {
    const child: GameObject = host.add(Child);

    expect(classInit).toHaveBeenCalledOnce();
    expect(child.onInit).toBe(classInit);
    expect(() => host.add(Async)).toThrow(/callbacks must be synchronous/);
  });
});

test('retains lifecycle teardown when the scope was disposed separately', async () => {
  const registered = vi.fn();
  const method = vi.fn();

  class Base extends ContainerObject {
    override onDestroy(): void {
      method();
    }
  }

  const Child = defineObject(Base, () => {
    onDestroy(registered);

    return {};
  });

  await play((host) => {
    const child = host.add(Child);

    child.scope.dispose();
    expect(registered).not.toHaveBeenCalled();
    child.destroy();
    expect(registered).toHaveBeenCalledBefore(method);
  });
});
