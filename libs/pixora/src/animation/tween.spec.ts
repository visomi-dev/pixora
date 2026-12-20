import { expect, test, vi } from 'vitest';

import { mountFixture, nextFrame, pixiCalls } from '../../test/app-fixture.js';
import { ContainerObject, createApp, Scene, signal, tween, type Tween, type TweenEasing } from '../index.js';

async function play<T extends Scene>(create: () => T, firstDelta = 1) {
  const app = await createApp<{ play: undefined; pause: undefined; next: undefined }>({ mount: mountFixture().mount });

  app.scenes.register('play', create);
  app.scenes.register('pause', Scene);
  app.scenes.register('next', Scene);

  const entered = app.scenes.goTo('play');

  nextFrame(app, firstDelta);

  await entered;

  return app;
}

test.each<[TweenEasing, number]>([
  ['linear', 25],
  ['ease-in', 6.25],
  ['ease-out', 43.75],
  ['ease-in-out', 12.5],
  [(t) => t ** 3, 1.5625],
])('interpolates a scalar with %s, delays and completes on the app clock', async (easing, quarter) => {
  const value = signal(0);
  const complete = vi.fn();
  const updated = vi.fn();
  let animation!: Tween;

  class Play extends Scene {
    readonly movement = (animation = tween(value, {
      to: 100,
      durationMs: 40,
      delayMs: 12,
      easing,
      onComplete: complete,
    }));

    override onUpdate(dt: number) {
      updated(dt, value.value);
    }
  }

  const app = await play(() => new Play(), 6);

  expect(value.value).toBe(0);
  nextFrame(app, 16);
  expect(updated).toHaveBeenLastCalledWith(16, quarter);
  nextFrame(app, 30);
  expect(value.value).toBe(100);
  const outcome = await animation.finished;

  expect(outcome).toBe('completed');
  expect(complete).toHaveBeenCalledOnce();
  animation.cancel();
  app.destroy();
});

test('copies vector values, lands exactly, and carries time through a zero-duration step and delay', async () => {
  const start = Object.freeze({ x: 0, y: 2, z: -4 });
  const end = { x: 10, y: 12, z: 16 };
  const value = signal<{ x: number; y: number; z: number }>(start);
  const values: unknown[] = [];
  let animation!: Tween;

  class Play extends Scene {
    override onInit() {
      animation = tween(
        value,
        [
          {
            to: end,
            durationMs: 10,
            onComplete: () => {
              values.push(value.value);
            },
          },
          {
            to: { x: 12, y: 14, z: 18 },
            durationMs: 0,
            onComplete: () => {
              values.push(value.value);
            },
          },
          { to: { x: 20, y: 22, z: 26 }, durationMs: 10, delayMs: 2, easing: () => 0.5 },
        ],
        this.scope,
      );
    }
  }

  const app = await play(() => new Play(), 5);

  expect(value.value).toEqual({ x: 5, y: 7, z: 6 });
  expect(value.value).not.toBe(start);
  end.x = -100;

  nextFrame(app, 12);
  expect(values).toEqual([
    { x: 10, y: 12, z: 16 },
    { x: 12, y: 14, z: 18 },
  ]);
  expect(values[0]).not.toBe(end);
  expect(value.value).toEqual({ x: 16, y: 18, z: 22 });
  nextFrame(app, 5);
  expect(value.value).toEqual({ x: 20, y: 22, z: 26 });

  await expect(animation.finished).resolves.toBe('completed');

  app.destroy();
});

test('pauses an object tween under a modal, resumes it, and cancels it when the scene exits', async () => {
  const value = signal({ x: 0, y: 0 });
  const complete = vi.fn();
  let animation!: Tween;

  class Marker extends ContainerObject {
    readonly movement = (animation = tween(value, { to: { x: 100, y: 200 }, durationMs: 100, onComplete: complete }));
  }

  class Play extends Scene {
    override onInit() {
      this.add(Marker);
    }
  }

  const app = await play(() => new Play(), 10);
  const paused = app.scenes.push('pause', undefined, { modal: true });

  nextFrame(app, 10);

  await paused;

  nextFrame(app, 20);
  expect(value.value).toEqual({ x: 10, y: 20 });

  const resumed = app.scenes.pop();

  nextFrame(app, 15);

  await resumed;

  expect(value.value).toEqual({ x: 25, y: 50 });
  const exited = app.scenes.goTo('next');

  nextFrame(app);

  await exited;

  await expect(animation.finished).resolves.toBe('cancelled');

  expect(complete).not.toHaveBeenCalled();
  app.destroy();
});

test('explicit cancellation and replacement settle without running pending steps', async () => {
  const value = signal(10);
  const complete = vi.fn();
  let first!: Tween;
  let second!: Tween;

  class Play extends Scene {
    override onInit() {
      first = tween(
        value,
        [
          { to: 20, durationMs: 100 },
          { to: 1, durationMs: 0, onComplete: complete },
        ],
        this.scope,
      );
    }

    override onUpdate() {
      second ??= tween(value, { to: 20, durationMs: 10, onComplete: complete }, this.scope);
    }
  }

  const app = await play(() => new Play(), 10);

  expect(value.value).toBe(11);

  await expect(first.finished).resolves.toBe('cancelled');

  second.cancel();
  second.cancel();
  nextFrame(app, 20);

  await expect(second.finished).resolves.toBe('cancelled');

  expect(value.value).toBe(11);
  expect(complete).not.toHaveBeenCalled();
  app.destroy();
});

test('reports throwing easing and completion callbacks and continues updating and rendering', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const easingError = new Error('easing failed');
  const completionError = new Error('completion failed');
  const asyncError = new Error('async completion failed');
  const value = signal(0);
  let failing!: Tween;
  let sequence!: Tween;

  class Play extends Scene {
    override onInit() {
      failing = tween(
        signal(0),
        {
          to: 1,
          durationMs: 100,
          easing: () => {
            throw easingError;
          },
        },
        this.scope,
      );
      sequence = tween(
        value,
        [
          {
            to: 2,
            durationMs: 0,
            onComplete: () => {
              throw completionError;
            },
          },
          {
            to: 3,
            durationMs: 0,
            onComplete: async () => {
              throw asyncError;
            },
          },
        ],
        this.scope,
      );
    }
  }

  const app = await play(() => new Play(), 10);

  await expect(failing.finished).resolves.toBe('cancelled');

  await expect(sequence.finished).resolves.toBe('completed');

  expect(value.value).toBe(3);
  expect(errors.mock.calls.map(([, error]) => error)).toEqual([easingError, completionError, asyncError]);
  expect(pixiCalls.render).toHaveBeenCalled();
  app.destroy();
});

test('requires an object scope and rejects invalid timeline values', async () => {
  const value = signal(0);

  expect(() => tween(value, { to: 10, durationMs: 10 })).toThrow(/scope/);

  class Play extends Scene {
    override onInit() {
      expect(() => tween(value, { to: 10, durationMs: -1 }, this.scope)).toThrow(/non-negative/);
    }
  }

  const app = await play(() => new Play());

  app.destroy();
});
