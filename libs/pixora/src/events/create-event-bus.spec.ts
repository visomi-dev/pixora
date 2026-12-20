import { expect, expectTypeOf, test, vi } from 'vitest';

import { mountFixture, nextFrame } from '../../test/app-fixture.js';
import { createApp, createEventBus, DestroyRef, EventBus, inject, Scene, Scope } from '../index.js';

type Messages = { score: { points: number }; ping: undefined };

test('delivers typed payloads and once unsubscribes before a recursive emit', () => {
  const bus = createEventBus<Messages>();
  const handler = vi.fn();

  bus.on('score', (payload) => {
    expectTypeOf(payload).toEqualTypeOf<{ points: number }>();
    handler(payload);
  });
  bus.once('score', (payload) => bus.emit('score', payload));
  bus.emit('score', { points: 42 });
  expect(handler.mock.calls).toEqual([[{ points: 42 }], [{ points: 42 }]]);
  bus.clear();
  bus.emit('score', { points: 13 });
  expect(handler).toHaveBeenCalledTimes(2);
});

test('handles removal, addition, errors, and independent subscriptions to the same callback', () => {
  const bus = createEventBus<Messages>();
  const handler = vi.fn();
  const removed = vi.fn();
  const added = vi.fn();
  const error = new Error('synthetic handler failure');
  const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const first = bus.once('ping', () => {
    remove();
    bus.on('ping', added);

    throw error;
  });
  const remove = bus.on('ping', removed);
  const unsubscribe = bus.on('ping', handler);

  bus.on('ping', handler);
  bus.emit('ping', undefined);
  expect(removed).not.toHaveBeenCalled();
  expect(added).not.toHaveBeenCalled();
  expect(handler).toHaveBeenCalledTimes(2);
  expect(report).toHaveBeenCalledWith('Pixora event handler error', error);
  first();
  unsubscribe();
  unsubscribe();
  bus.emit('ping', undefined);
  expect(handler).toHaveBeenCalledTimes(3);
  expect(added).toHaveBeenCalledOnce();
});

test('uses the active scope or an explicit scope and closes an owned bus on disposal', () => {
  const owner = new Scope();
  const explicit = owner.createChild();
  const implicit = owner.createChild();
  const bus = owner.run(() => createEventBus<Messages>());
  const activeHandler = vi.fn();
  const explicitHandler = vi.fn();
  const busHandler = vi.fn();

  implicit.run(() => {
    bus.on('ping', activeHandler);
    bus.on('ping', explicitHandler, explicit);
  });
  bus.on('ping', busHandler);
  implicit.dispose();
  bus.emit('ping', undefined);
  expect(activeHandler).not.toHaveBeenCalled();
  expect(explicitHandler).toHaveBeenCalledOnce();
  expect(busHandler).toHaveBeenCalledOnce();
  owner.dispose();
  bus.on('ping', busHandler);
  bus.emit('ping', undefined);
  expect(busHandler).toHaveBeenCalledOnce();
});

test('injects the shared app bus and allows an independently owned scene override', async () => {
  const { mount } = mountFixture();
  const app = await createApp<{ play: undefined; other: undefined }>({ mount });
  const shared = app.injector.get<EventBus<Messages>>(EventBus);
  const handler = vi.fn();
  const buses: EventBus<Messages>[] = [];

  class Play extends Scene {
    readonly bus = inject<EventBus<Messages>>(EventBus);
    readonly unsubscribe = this.bus.on('score', handler);

    override onInit() {
      buses.push(this.bus);
    }
  }

  app.scenes.register('play', Play, {
    providers: [{ provide: EventBus, useFactory: createEventBus<Messages>, deps: [DestroyRef] }],
  });
  app.scenes.register('other', Play);

  const enter = app.scenes.goTo('play');

  nextFrame(app);

  await enter;

  shared.emit('score', { points: 1 });
  expect(handler).not.toHaveBeenCalled();
  buses[0].emit('score', { points: 2 });
  expect(handler).toHaveBeenCalledOnce();

  const replace = app.scenes.goTo('other');

  nextFrame(app);

  await replace;

  expect(buses[1]).toBe(shared);
  buses[0].on('score', handler);
  buses[0].emit('score', { points: 3 });
  expect(handler).toHaveBeenCalledOnce();
  shared.emit('score', { points: 4 });
  expect(handler).toHaveBeenCalledTimes(2);
  app.destroy();
  shared.on('score', handler);
  shared.emit('score', { points: 5 });
  expect(handler).toHaveBeenCalledTimes(2);
});
