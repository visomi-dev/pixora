import { Container } from 'pixi.js';
import { expect, test, vi } from 'vitest';

import {
  computed,
  ContainerObject,
  createInjector,
  DestroyRef,
  effect,
  GameObject,
  inject,
  input,
  signal,
} from '../index.js';
import { FrameWriteQueue } from '../reactive/frame-write-queue.js';

import { createRootObject } from './game-object.js';

test.each(['constructor', 'binding', 'onInit', 'effect', 'attachment'] as const)(
  'rolls back the object subtree when %s fails',
  (stage) => {
    const queue = new FrameWriteQueue();
    const root = createRootObject(ContainerObject, { queue, injector: createInjector([]) });
    const existing = root.add(ContainerObject);
    const failure = new Error(stage);
    const displayDestroyed = vi.fn();
    const childDestroyed = vi.fn();
    const cleanup = vi.fn();
    const hook = vi.fn();
    const unwatched = vi.fn();
    const source = signal(3, { unwatched });

    const failEffect = () => {
      if (stage === 'effect') {
        throw failure;
      }
    };

    class Broken extends GameObject<Container> {
      readonly x = input(0);
      readonly y = computed(() => {
        if (stage === 'binding') {
          throw failure;
        }

        return this.x.value;
      });

      constructor() {
        super(new Container());
        inject(DestroyRef).onDestroy(cleanup);
        this.display.on('destroyed', displayDestroyed);

        if (stage === 'constructor') {
          throw failure;
        }

        if (stage === 'attachment') {
          this.display.on('added', () => {
            throw failure;
          });
        }
      }

      override onInit() {
        this.add(ContainerObject, { inputs: { x: source } }).display.on('destroyed', childDestroyed);

        if (stage === 'onInit') {
          throw failure;
        }
      }

      override onDestroy() {
        hook();
      }

      readonly run = effect(failEffect);
    }

    expect(() => root.add(Broken, { inputs: { x: source } })).toThrow(failure);
    expect(root.children).toEqual([existing]);
    expect(root.display.children).toEqual([existing.display]);
    expect(displayDestroyed).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(hook).toHaveBeenCalledTimes(Number(stage === 'effect' || stage === 'attachment'));
    expect(childDestroyed).toHaveBeenCalledTimes(Number(stage !== 'constructor' && stage !== 'binding'));
    expect(unwatched).toHaveBeenCalledTimes(Number(stage !== 'constructor'));
    source.value = 8;
    expect(() => queue.flush()).not.toThrow();
    root.destroy();
  },
);

test('reports hook and scope failures after attempting every child and display cleanup', () => {
  const hookError = new Error('child hook');
  const scopeError = new Error('parent cleanup');
  const root = createRootObject(ContainerObject, { queue: new FrameWriteQueue(), injector: createInjector([]) });

  class Child extends ContainerObject {
    override onDestroy() {
      throw hookError;
    }
  }

  const child = root.add(Child);
  const sibling = root.add(ContainerObject);

  root.scope.onDestroy(() => {
    throw scopeError;
  });
  expect(() => root.destroy()).toThrow(expect.objectContaining({ errors: [hookError, scopeError] }));
  expect([root, child, sibling].every((object) => object.display.destroyed)).toBe(true);
  expect(() => root.destroy()).not.toThrow();
});
