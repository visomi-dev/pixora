import { Graphics, Sprite, Texture } from 'pixi.js';
import { expect, expectTypeOf, test, vi } from 'vitest';

import {
  computed,
  ContainerObject,
  createInjector,
  DestroyRef,
  effect,
  GameObject,
  inject,
  InjectionToken,
  input,
  type InputSignal,
  Scope,
  signal,
} from '../index.js';
import { FrameWriteQueue } from '../reactive/frame-write-queue.js';

import { createRootObject } from './game-object.js';
import { runObjectUpdates } from './update-tree.js';

function createRuntime(injector = createInjector([])) {
  return { injector, queue: new FrameWriteQueue() };
}

test('initializes children synchronously and attaches them in insertion order', () => {
  const log: string[] = [];
  const token = new InjectionToken<{ multiplier: number }>('scene service');
  const service = { multiplier: 2 };
  const runtime = createRuntime(createInjector([{ provide: token, useValue: service }]));

  class Child extends GameObject<Sprite> {
    readonly service = inject(token);
    readonly x = input.required<number>();
    readonly multiplier = signal(this.service.multiplier);
    readonly scaledX = computed(() => this.x.value * this.multiplier.value);

    constructor() {
      super(new Sprite(Texture.WHITE));
      log.push('construct child');
    }

    override onInit() {
      log.push(`init child at ${this.x.value}`);
      expect(this.display.parent).toBeNull();
    }

    readonly report = effect(() => {
      log.push(`effect child at ${this.scaledX.value}`);
    });
  }

  class Parent extends ContainerObject {
    readonly service = inject(token);

    override onInit() {
      log.push('init parent');
      expect(this.add(Child, { inputs: { x: 3 } }).service).toBe(this.service);
      this.add(Child, { inputs: { x: 7 } });
      log.push('finish parent');
    }

    readonly report = effect(() => {
      log.push(`effect parent with ${this.children.length} children`);
    });
  }

  const root = createRootObject(Parent, runtime);

  expect(log).toEqual([
    'init parent',
    'construct child',
    'init child at 3',
    'effect child at 6',
    'construct child',
    'init child at 7',
    'effect child at 14',
    'finish parent',
    'effect parent with 2 children',
  ]);
  expect(root.display.children).toEqual(root.children.map((child) => child.display));
  expect(root.display.children.map((display) => display.x)).toEqual([0, 0]);
  runtime.queue.flush();
  expect(root.display.children.map((display) => display.x)).toEqual([3, 7]);
  root.destroy();
  expect(Texture.WHITE.destroyed).toBe(false);
});

test('uses native computed inputs for defaults, plain objects, and connected signals', () => {
  const unwatched = vi.fn();
  const watched = vi.fn();
  const source = signal(3, { unwatched, watched });
  const plain = { value: 'plain' };
  const external = new Scope();
  const root = createRootObject(ContainerObject, createRuntime());

  class ParentInputs extends ContainerObject {
    readonly speed = input.required<number>();
  }

  class Child extends ParentInputs {
    readonly settings = input({ value: 'default' });
    readonly label = input('label');
    readonly multiplier = input(2);
    readonly product = computed(() => this.speed.value * this.multiplier.value);
  }

  const child = root.add(Child, { inputs: { speed: source, settings: plain, label: 'constant' } });
  const log = vi.fn();

  external.run(() => effect(() => log(child.product.value)));
  expect(child.speed).toBeInstanceOf(computed(() => 0).constructor);
  expect(child.settings.value).toBe(plain);
  expect(child.label.value).toBe('constant');
  expect(child.multiplier.value).toBe(2);
  expect(watched).toHaveBeenCalledTimes(1);
  source.value = 4;
  expect(log.mock.calls).toEqual([[6], [8]]);
  root.destroy();
  expect(unwatched).toHaveBeenCalledTimes(1);
  source.value = 5;
  expect(log.mock.calls).toEqual([[6], [8]]);
  external.dispose();
});

test('validates input context, required access, and runtime input keys before onInit', () => {
  const runtime = createRuntime();
  const root = createRootObject(ContainerObject, runtime);
  const init = vi.fn();
  const destroyed = vi.fn();
  const state = vi.fn();

  class Child extends ContainerObject {
    readonly required = input.required<number | undefined>();
    readonly fallback = input(2);
    readonly normalState = signal(1);

    constructor() {
      super();
      this.display.on('destroyed', destroyed);
      expect(this.fallback.value).toBe(2);
      expect(() => this.required.value).toThrow(/before inputs are connected/);
    }

    override onInit() {
      init(this.fallback.value, this.required.value);
      expect(() => input(1)).toThrow(/object construction/);
      expect(() => input.required()).toThrow(/object construction/);
    }

    readonly observe = effect(() => state(this.required.value));
  }

  expect(() => input(0)).toThrow(/object construction/);
  expect(() => input.required()).toThrow(/object construction/);

  // @ts-expect-error Simulate JavaScript omitting the required input.
  expect(() => root.add(Child, { inputs: {} })).toThrow(/Missing required Pixora input "required"/);
  // @ts-expect-error Simulate JavaScript providing a non-input field.
  expect(() => root.add(Child, { inputs: { required: 1, normalState: 3 } })).toThrow(
    /Unknown Pixora input "normalState"/,
  );
  expect(init).not.toHaveBeenCalled();
  expect(state).not.toHaveBeenCalled();
  expect(destroyed).toHaveBeenCalledTimes(2);
  expect(root.children).toEqual([]);
  expect(root.display.children).toEqual([]);

  const child = root.add(Child, { inputs: { required: undefined, fallback: 6 } });

  expect(init).toHaveBeenCalledWith(6, undefined);
  expect(state).toHaveBeenCalledWith(undefined);
  expect(child.fallback.value).toBe(6);
  root.destroy();
});

const initialState = () => 1;

test('infers precisely typed inherited inputs and returns the subclass', () => {
  const root = createRootObject(ContainerObject, createRuntime());
  const key = Symbol('optional');

  class Base extends ContainerObject {
    readonly speed = input.required<number>();
  }

  class Player extends Base {
    readonly name = input('ship');
    readonly [key] = input(false);
    readonly state = computed(initialState);
  }

  class WithoutInputs extends GameObject<Graphics> {
    constructor() {
      super(new Graphics());
    }
  }

  class WithConstructorArgument extends ContainerObject {
    constructor(_name: string) {
      super();
    }
  }

  const player = root.add(Player, { inputs: { speed: computed(() => 1), [key]: true } });

  expectTypeOf(player).toEqualTypeOf<Player>();
  expectTypeOf(player.speed).toEqualTypeOf<InputSignal<number, true>>();
  expectTypeOf(player.name).toEqualTypeOf<InputSignal<string>>();
  expectTypeOf(player.state).not.toExtend<InputSignal<number>>();
  expect(player[key].value).toBe(true);

  root.add(ContainerObject);
  root.add(ContainerObject, {});
  root.add(ContainerObject, { inputs: {} });
  root.add(WithoutInputs);
  root.add(Player, { inputs: { speed: 1, name: signal('player') } });

  const checkErrors = () => {
    // @ts-expect-error Inherited input is required.
    root.add(Player);
    // @ts-expect-error Inherited input is required.
    root.add(Player, { inputs: { name: 'name' } });
    // @ts-expect-error Wrong constant type.
    root.add(Player, { inputs: { speed: 'fast' } });
    // @ts-expect-error Wrong signal type.
    root.add(Player, { inputs: { speed: 2, name: signal(2) } });
    // @ts-expect-error Unknown input.
    root.add(Player, { inputs: { speed: 2, state: 3 } });

    const values = { speed: 2, typo: 3 };
    const noInputs = { typo: 3 };

    // @ts-expect-error Unknown keys are rejected on variables as well.
    root.add(Player, { inputs: values });
    // @ts-expect-error A class without inputs cannot accept any keys.
    root.add(WithoutInputs, { inputs: noInputs });
    // @ts-expect-error Constructors must be callable without arguments.
    root.add(WithConstructorArgument);
    // @ts-expect-error Inputs are read-only.
    player.speed.value = 9;
    // @ts-expect-error Game object children are read-only.
    root.children.push(player);
  };

  expectTypeOf(checkErrors).toEqualTypeOf<() => void>();
  root.destroy();
});

test('suppresses construction reads in an enclosing effect and computed', () => {
  const source = signal(1);
  const watched = vi.fn();
  const inner = signal(2, { watched });
  const root = createRootObject(ContainerObject, createRuntime());
  const scope = new Scope();
  const calls = vi.fn();

  class Child extends ContainerObject {
    readonly snapshot = source.value;
    readonly again = input(0);

    override onInit() {
      calls(source.value, this.snapshot, this.again.value);
    }
  }

  scope.run(() =>
    effect(() => {
      root.add(Child, { inputs: { again: inner } });
    }),
  );

  const creation = computed(() => root.add(Child, { inputs: { again: inner } }));
  const result = creation.value;

  source.value = 4;
  inner.value = 5;
  expect(creation.value).toBe(result);
  expect(calls.mock.calls).toEqual([
    [1, 1, 2],
    [1, 1, 2],
  ]);
  expect(watched).not.toHaveBeenCalled();
  scope.dispose();
  root.destroy();
});

test('can cancel a field effect before initialization completes', () => {
  const run = vi.fn();

  class Child extends ContainerObject {
    override onInit() {
      this.stop();
    }

    readonly stop = effect(run);
  }

  const child = createRootObject(Child, createRuntime());

  expect(run).not.toHaveBeenCalled();
  child.destroy();
});

test('cascades child destruction before hooks, scope cleanup, and display destruction', () => {
  const log: string[] = [];
  const unwatched = vi.fn();
  const source = signal(7, { unwatched });
  const runtime = createRuntime();

  class Node extends ContainerObject {
    private readonly destroyRef = inject(DestroyRef);

    readonly name = input.required<string>();

    override onInit() {
      this.destroyRef.onDestroy(() => log.push(`scope ${this.name.value}`));
      this.display.on('destroyed', () => log.push(`display ${this.name.value}`));
    }

    override onDestroy() {
      expect(this.children).toEqual([]);
      expect(this.scope.disposed).toBe(false);
      expect(this.display.destroyed).toBe(false);
      log.push(`hook ${this.name.value}`);
    }
  }

  const root = createRootObject(Node, runtime, { inputs: { name: 'root', x: source } });
  const child = root.add(Node, { inputs: { name: 'child', x: source } });
  const grandchild = child.add(Node, { inputs: { name: 'grandchild', x: source } });
  const sibling = root.add(Node, { inputs: { name: 'sibling' } });

  root.destroy();
  root.destroy();
  grandchild.destroy();
  runtime.queue.flush();
  expect(log).toEqual([
    'hook grandchild',
    'scope grandchild',
    'display grandchild',
    'hook child',
    'scope child',
    'display child',
    'hook sibling',
    'scope sibling',
    'display sibling',
    'hook root',
    'scope root',
    'display root',
  ]);
  expect([root, child, grandchild, sibling].every((object) => object.display.destroyed)).toBe(true);
  expect(unwatched).toHaveBeenCalledTimes(1);
  expect(() => root.add(ContainerObject)).toThrow(/parent is live/);
});

test('updates a frame snapshot in tree order and skips destroyed objects', () => {
  const log: string[] = [];
  const runtime = createRuntime();

  class Node extends ContainerObject {
    readonly name = input.required<string>();

    action?: () => void;

    override onUpdate(dt: number) {
      log.push(`${this.name.value} ${dt}`);
      this.action?.();
    }
  }

  const root = createRootObject(Node, runtime, { inputs: { name: 'root' } });
  const first = root.add(Node, { inputs: { name: 'first' } });
  const removed = root.add(Node, { inputs: { name: 'removed' } });
  const kept = root.add(Node, { inputs: { name: 'kept' } });

  first.add(Node, { inputs: { name: 'first child' } });
  first.action = () => {
    first.destroy();
    removed.destroy();
    kept.add(Node, { inputs: { name: 'new grandchild' } });
    root.add(Node, { inputs: { name: 'new sibling' } });
  };
  runObjectUpdates([root], 16);
  expect(log).toEqual(['root 16', 'first 16', 'kept 16']);
  expect(root.children).toHaveLength(2);
  expect(root.children[0]).toBe(kept);
  expect(root.display.children).toEqual(root.children.map((child) => child.display));

  log.length = 0;
  runObjectUpdates([root], 20);
  expect(log).toEqual(['root 20', 'kept 20', 'new grandchild 20', 'new sibling 20']);
  root.destroy();
});

test('accepts a structural display with vector rotation and no tint or alpha', () => {
  class Display {
    readonly children: Display[] = [];

    rotation = { x: 0, y: 0, z: 0 };
    destroyed = false;

    addChild<U extends Display[]>(...children: U): U[0] {
      this.children.push(...children);

      return children[0];
    }

    removeChild<U extends Display[]>(...children: U): U[0] {
      for (const child of children) {
        const index = this.children.indexOf(child);

        if (index >= 0) {
          this.children.splice(index, 1);
        }
      }

      return children[0];
    }

    destroy() {
      this.destroyed = true;
    }
  }

  class Object3D extends GameObject<Display> {
    readonly rotation = signal({ x: 0, y: 0, z: 0 });

    constructor() {
      super(new Display());
    }
  }

  class Invalid extends Object3D {
    readonly alpha = signal(1);
  }

  const runtime = createRuntime();
  const root = createRootObject(Object3D, runtime);
  const child = root.add(Object3D);
  const rotation = { x: 1, y: 2, z: 3 };

  child.rotation.value = rotation;
  runtime.queue.flush();
  expect(child.display.rotation).toEqual(rotation);
  expect(() => root.add(Invalid)).toThrow(/display object has no "alpha" property/);
  expect(root.display.children).toEqual([child.display]);
  child.destroy();
  expect(child.display.destroyed).toBe(true);
  expect(root.display.children).toEqual([]);
  root.destroy();
});
