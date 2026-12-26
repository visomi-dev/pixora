import { EventBoundary, Graphics } from 'pixi.js';
import { expect, test, vi } from 'vitest';

import { mountFixture, nextFrame, pixiPointer } from '../../test/app-fixture';
import { type App, createApp, defineObject, GameObject, injectPointer, type PointerDrag, Scene, Scope } from '../index';

async function transition(app: Pick<App, 'pixi'>, change: Promise<void>): Promise<void> {
  nextFrame(app);

  await change;
}

function touch(target: EventTarget, type: string, pointerId: number, clientX: number, clientY: number): void {
  target.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY, button: 0 }));
}

class TargetDisplay extends GameObject<Graphics> {
  constructor() {
    super(new Graphics().rect(0, 0, 70, 70).fill('red'));
    this.display.position.set(40, 50);
    this.display.scale.set(2);
  }
}

class Target extends TargetDisplay {
  readonly pointer = injectPointer();
}

const FunctionalTarget = defineObject(TargetDisplay, () => ({ pointer: injectPointer() }));

async function mountDragTarget(definition: typeof Target = Target) {
  const { mount, view, document } = mountFixture();
  const app = await createApp<{ play: undefined; overlay: undefined }>({ mount });
  const boundary = new EventBoundary(app.pixi.stage);
  let target!: Target;

  class Play extends Scene {
    override onInit(): void {
      target = this.add(definition);
    }
  }

  app.scenes.register('play', Play);
  app.scenes.register('overlay', Scene);

  await transition(app, app.scenes.goTo('play'));

  return { app, boundary, target, view, document };
}

test.each([
  { object: 'class', definition: Target, device: 'mouse', pointerId: 1 },
  { object: 'class', definition: Target, device: 'touch', pointerId: 2 },
  { object: 'function', definition: FunctionalTarget, device: 'mouse', pointerId: 1 },
  { object: 'function', definition: FunctionalTarget, device: 'touch', pointerId: 2 },
])('cancels a $device drag on a $object object when a modal takes input', async ({ definition, pointerId }) => {
  const { app, boundary, target, view } = await mountDragTarget(definition);
  const drags = vi.fn<(sample: PointerDrag) => void>();
  const states: boolean[][] = [];
  const tap = vi.fn();
  const { pointer } = target;

  pointer.onDrag((sample) => {
    drags(sample);

    if (sample.phase === 'cancel') {
      states.push([pointer.pressed.value, pointer.hovered.value]);
    }
  }, target.scope);
  pointer.onTap(tap);

  pixiPointer(boundary, 'pointerdown', pointerId, 60, 74);
  pixiPointer(boundary, 'pointermove', pointerId, 64, 74);
  nextFrame(app);
  expect(pointer.pressed.value).toBe(true);
  expect(pointer.hovered.value).toBe(pointerId === 1);

  // The scene transition runs before the input queue is published.
  pixiPointer(boundary, 'pointermove', pointerId, 68, 74);
  pixiPointer(boundary, 'pointerup', pointerId, 68, 74);
  pixiPointer(boundary, 'pointerdown', 3, 60, 74);

  await transition(app, app.scenes.push('overlay', undefined, { modal: true }));

  expect(drags.mock.calls.map(([sample]) => sample.phase)).toEqual(['start', 'move', 'cancel']);
  expect(drags).toHaveBeenLastCalledWith({
    phase: 'cancel',
    pointerId,
    x: 12,
    y: 12,
    viewport: { x: 64, y: 74 },
  });
  expect(states).toEqual([[false, false]]);

  await transition(app, app.scenes.pop());

  pixiPointer(boundary, 'pointermove', pointerId, 64, 74);
  pixiPointer(boundary, 'pointerup', pointerId, 64, 74);
  touch(view, 'pointercancel', pointerId, 64, 74);
  touch(app.pixi.canvas, 'lostpointercapture', pointerId, 64, 74);
  pixiPointer(boundary, 'pointerup', 3, 60, 74);
  nextFrame(app);
  expect(drags).toHaveBeenCalledTimes(3);
  expect(tap).not.toHaveBeenCalled();

  pixiPointer(boundary, 'pointerdown', pointerId, 60, 74);
  pixiPointer(boundary, 'pointerup', pointerId, 60, 74);
  nextFrame(app);
  expect(drags.mock.calls.map(([sample]) => sample.phase)).toEqual(['start', 'move', 'cancel', 'start', 'end']);
  expect(tap).toHaveBeenCalledOnce();
  app.destroy();
});

test.each(['window blur', 'hidden document', 'scene exit', 'object destruction', 'app destruction'] as const)(
  'cancels an active drag on %s',
  async (interruption) => {
    const { app, boundary, target, view, document } = await mountDragTarget();
    const drag = vi.fn<(sample: PointerDrag) => void>();
    const removed = vi.fn<(sample: PointerDrag) => void>();
    const separate = new Scope();
    const unsubscribe = target.scope.run(() => target.pointer.onDrag(removed));

    target.scope.run(() => target.pointer.onDrag(drag));
    target.pointer.onDrag(removed, separate);
    pixiPointer(boundary, 'pointerdown', 1, 60, 74);
    nextFrame(app);
    expect(removed).toHaveBeenCalledTimes(2);
    removed.mockClear();
    unsubscribe();
    separate.dispose();
    expect(target.pointer.pressed.value).toBe(true);

    switch (interruption) {
      case 'window blur':
        view.dispatchEvent(new Event('blur'));
        nextFrame(app);
        break;
      case 'hidden document':
        document.hidden = true;
        document.dispatchEvent(new Event('visibilitychange'));
        nextFrame(app);
        break;
      case 'scene exit':
        await transition(app, app.scenes.goTo('overlay'));

        break;
      case 'object destruction':
        pixiPointer(boundary, 'pointerup', 1, 60, 74);
        target.destroy();
        nextFrame(app);
        break;
      case 'app destruction':
        app.destroy();
        break;
    }

    expect(drag.mock.calls.map(([sample]) => sample.phase)).toEqual(['start', 'cancel']);
    expect(drag).toHaveBeenLastCalledWith({ phase: 'cancel', pointerId: 1, x: 10, y: 12, viewport: { x: 60, y: 74 } });
    expect(removed).not.toHaveBeenCalled();
    app.destroy();
    expect(drag).toHaveBeenCalledTimes(2);
  },
);

test.each(['destroy the object', 'pop the modal'])(
  'cancels both pointers when a cancel handler can %s',
  async (action) => {
    const { app, boundary, target } = await mountDragTarget();
    const first = vi.fn<(sample: PointerDrag) => void>();
    const second = vi.fn<(sample: PointerDrag) => void>();
    let pop: Promise<void> | undefined;

    target.pointer.onDrag((sample) => {
      first(sample);

      if (sample.phase === 'cancel' && sample.pointerId === 2) {
        if (action === 'destroy the object') {
          target.destroy();
        } else {
          pop = app.scenes.pop();
        }
      }
    }, target.scope);
    target.pointer.onDrag(second, target.scope);
    pixiPointer(boundary, 'pointerdown', 2, 60, 74);
    pixiPointer(boundary, 'pointerdown', 3, 80, 94);
    nextFrame(app);

    await transition(app, app.scenes.push('overlay', undefined, { modal: true }));

    if (pop) {
      await transition(app, pop);
    }

    app.destroy();

    for (const drag of [first, second]) {
      expect(drag.mock.calls.map(([{ pointerId, phase }]) => [pointerId, phase])).toEqual([
        [2, 'start'],
        [3, 'start'],
        [2, 'cancel'],
        [3, 'cancel'],
      ]);
      expect(drag.mock.calls.slice(2).map(([{ viewport }]) => viewport)).toEqual([
        { x: 60, y: 74 },
        { x: 80, y: 94 },
      ]);
    }
  },
);

test.each(['start', 'end'] as const)(
  'finishes publishing %s when a drag handler destroys the object',
  async (phase) => {
    const { app, boundary, target } = await mountDragTarget();
    const drag = vi.fn<(sample: PointerDrag) => void>();

    target.pointer.onDrag((sample) => {
      if (sample.phase === phase) {
        target.destroy();
      }
    }, target.scope);
    target.pointer.onDrag(drag, target.scope);
    pixiPointer(boundary, 'pointerdown', 1, 60, 74);
    pixiPointer(boundary, 'pointerup', 1, 60, 74);
    nextFrame(app);
    expect(drag.mock.calls.map(([sample]) => sample.phase)).toEqual(['start', phase === 'start' ? 'cancel' : 'end']);
    app.destroy();
  },
);
