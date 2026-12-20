import { Graphics, Sprite, Text, Texture } from 'pixi.js';
import { expect, test, vi } from 'vitest';

import {
  computed,
  ContainerObject,
  createInjector,
  GameObject,
  GraphicsObject,
  signal,
  SpriteObject,
  TextObject,
} from '../index.js';
import { FrameWriteQueue } from '../reactive/frame-write-queue.js';

import { createRootObject } from './game-object.js';

test('coalesces every common transform binding and cancels queued writes when detached', () => {
  const queue = new FrameWriteQueue();
  const root = createRootObject(ContainerObject, { queue, injector: createInjector([]) });
  const unwatched = vi.fn();
  const x = signal(1, { unwatched });
  const sprite = root.add(SpriteObject, {
    inputs: {
      x,
      y: computed(() => x.value * 2),
      rotation: 0.5,
      scale: { x: 2, y: 3 },
      alpha: 0.5,
      visible: false,
      tint: '#112233',
    },
  });

  expect(sprite.display).toBeInstanceOf(Sprite);
  expect(sprite.display.x).toBe(0);
  x.value = 3;
  queue.flush();

  expect(sprite.display).toMatchObject({
    x: 3,
    y: 6,
    rotation: 0.5,
    scale: { x: 2, y: 3 },
    alpha: 0.5,
    visible: false,
    tint: 0x112233,
  });
  const setX = vi.spyOn(sprite.display, 'x', 'set');

  x.value = 4;
  sprite.destroy();
  x.value = 5;
  queue.flush();
  expect(setX).not.toHaveBeenCalled();
  expect(unwatched).toHaveBeenCalledTimes(1);
  expect(root.children).toEqual([]);
  expect(root.display.children).toEqual([]);
  root.destroy();
});

test('binds writable signal fields and leaves plain fields alone', () => {
  class Shape extends GameObject<Graphics> {
    readonly x = signal(4);
    readonly y = { value: 900 };

    constructor() {
      super(new Graphics());
    }
  }

  const queue = new FrameWriteQueue();
  const shape = createRootObject(Shape, { queue, injector: createInjector([]) });

  queue.flush();
  expect(shape.display.x).toBe(4);
  expect(shape.display.y).toBe(0);
  shape.x.value = 8;
  queue.flush();
  expect(shape.display.x).toBe(8);
  shape.destroy();
});

test('supports reactive sprite texture and anchor, text and style, and graphics redraw', () => {
  const queue = new FrameWriteQueue();
  const root = createRootObject(ContainerObject, { queue, injector: createInjector([]) });
  const watched = vi.fn();
  const texture = signal<Texture>(Texture.WHITE, { watched });
  const anchor = signal(0.5);
  const text = signal('Ready');
  const style = signal({ fontSize: 20 });
  const radius = signal(5);
  const draw = vi.fn((graphics: Graphics) => graphics.circle(0, 0, radius.value).fill(0xffffff));

  class SpriteWithInit extends SpriteObject {
    override onInit() {
      expect(watched).toHaveBeenCalledTimes(1);
    }
  }

  const sprite = root.add(SpriteWithInit, { inputs: { texture, anchor } });
  const label = root.add(TextObject, { inputs: { text, style } });
  const shape = root.add(GraphicsObject, { inputs: { draw } });

  expect(label.display).toBeInstanceOf(Text);
  expect(shape.display).toBeInstanceOf(Graphics);
  expect(draw).toHaveBeenCalledTimes(1);
  expect(shape.display.context.instructions).toHaveLength(1);
  queue.flush();
  expect(sprite.display.texture).toBe(Texture.WHITE);
  expect(sprite.display.anchor).toMatchObject({ x: 0.5, y: 0.5 });
  expect(label.display.text).toBe('Ready');
  expect(label.display.style.fontSize).toBe(20);

  texture.value = Texture.EMPTY;
  anchor.value = 1;
  text.value = 'Go';
  style.value = { fontSize: 30 };
  radius.value = 10;
  queue.flush();
  expect(sprite.display.texture).toBe(Texture.EMPTY);
  expect(sprite.display.anchor).toMatchObject({ x: 1, y: 1 });
  expect(label.display.text).toBe('Go');
  expect(label.display.style.fontSize).toBe(30);
  expect(draw).toHaveBeenCalledTimes(2);
  expect(shape.display.context.instructions).toHaveLength(1);
  root.destroy();
  radius.value = 15;
  expect(draw).toHaveBeenCalledTimes(2);
  expect(Texture.EMPTY.destroyed).toBe(false);
});
