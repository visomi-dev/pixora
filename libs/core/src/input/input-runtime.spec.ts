import { EventBoundary, Graphics } from 'pixi.js';
import { expect, test, vi } from 'vitest';

import { mountFixture, nextFrame, pixiPointer } from '../../test/app-fixture';
import { type App, createApp, GameObject, inject, injectPointer, Input, Scene, Scope, VirtualGamepad } from '../index';

async function transition(app: Pick<App, 'pixi'>, change: Promise<void>): Promise<void> {
  nextFrame(app);

  await change;
}

function key(target: EventTarget, type: string, code: string, options: object = {}): Event {
  const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { code, ...options });

  target.dispatchEvent(event);

  return event;
}

function touch(target: EventTarget, type: string, pointerId: number, clientX: number, clientY: number): void {
  target.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY, button: 0 }));
}

test('publishes transient keyboard transitions before update and suppresses canvas scroll keys only', async () => {
  const { mount, document, view } = mountFixture();
  const app = await createApp<{ play: undefined }>({ mount });
  const transitions: string[] = [];
  const states: boolean[] = [];
  const canvas = app.pixi.canvas;

  class Play extends Scene {
    readonly keyboard = inject(Input).keyboard;
    readonly held = this.keyboard.isHeld('Space');
    readonly down = this.keyboard.onDown((code) => transitions.push(`down ${code} ${this.held.value}`));
    readonly up = this.keyboard.onUp((code) => transitions.push(`up ${code} ${this.held.value}`));

    override onInit() {
      expect(this.keyboard.isHeld('Space')).toBe(this.held);
      expect(this.held.value).toBe(false);
    }

    override onUpdate() {
      states.push(this.held.value);
    }
  }

  app.scenes.register('play', Play);

  await transition(app, app.scenes.goTo('play'));

  expect(canvas.tabIndex).toBe(0);
  expect(key(canvas, 'keydown', 'Space').defaultPrevented).toBe(true);
  expect(key(canvas, 'keydown', 'Space', { repeat: true }).defaultPrevented).toBe(true);
  key(canvas, 'keydown', 'Space');
  key(canvas, 'keyup', 'Space');
  expect(transitions).toEqual([]);
  nextFrame(app);
  expect(transitions).toEqual(['down Space true', 'up Space false']);
  expect(states.at(-1)).toBe(false);
  expect(key(canvas, 'keydown', 'ArrowLeft', { ctrlKey: true }).defaultPrevented).toBe(false);
  expect(key(document, 'keydown', 'Space').defaultPrevented).toBe(false);
  expect(key(canvas, 'keydown', 'Space', { isComposing: true }).defaultPrevented).toBe(false);

  for (const target of [canvas, view, document]) {
    key(canvas, 'keydown', 'Space');
    nextFrame(app);
    expect(states.at(-1)).toBe(true);

    if (target === document) {
      document.hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    } else {
      target.dispatchEvent(new Event('blur'));
    }

    nextFrame(app);
    expect(states.at(-1)).toBe(false);
    document.hidden = false;
  }

  expect(transitions.filter((entry) => entry.startsWith('up'))).toEqual(['up Space false']);
  app.destroy();
});

test('recognizes all gestures in viewport units and resets an interrupted contact', async () => {
  vi.useFakeTimers();

  try {
    const { mount, view } = mountFixture(800, 300, 2);
    const app = await createApp({ mount, viewport: { mode: 'fit', width: 320, height: 200 } });
    const gestures = app.injector.get<Input>(Input).gestures;
    const onGesture = vi.fn();

    gestures.onGesture(onGesture);
    expect(gestures.lastGesture.value).toBeNull();
    expect(gestures.isTouching.value).toBe(false);
    nextFrame(app);

    const canvas = app.pixi.canvas;
    const initialTimers = vi.getTimerCount();
    const start = () => touch(canvas, 'pointerdown', 2, 310, 150);
    const end = (x: number, y: number) => touch(view, 'pointerup', 2, x, y);

    touch(canvas, 'pointerdown', 3, 100, 100);
    touch(view, 'pointerup', 3, 310, 150);
    start();
    end(310, 150);
    expect(onGesture).not.toHaveBeenCalled();
    nextFrame(app);
    expect(onGesture).toHaveBeenCalledExactlyOnceWith({ type: 'tap', x: 100, y: 100 });

    for (const [type, x, y, sign] of [
      ['swipeRight', 430, 150, 1],
      ['swipeLeft', 190, 150, -1],
      ['swipeDown', 310, 270, 1],
      ['swipeUp', 310, 30, -1],
    ] as const) {
      start();
      end(x, y);
      nextFrame(app);
      expect(gestures.lastGesture.value).toMatchObject({ type, velocity: expect.any(Number) });

      const gesture = gestures.lastGesture.value;

      expect(Math.sign(gesture && 'velocity' in gesture ? gesture.velocity : 0)).toBe(sign);
    }

    start();
    nextFrame(app);
    expect(gestures.isTouching.value).toBe(true);
    vi.advanceTimersByTime(500);
    expect(gestures.lastGesture.value?.type).toBe('swipeUp');
    nextFrame(app);
    expect(gestures.lastGesture.value).toEqual({ type: 'longPress', x: 100, y: 100 });
    expect(gestures.isTouching.value).toBe(true);
    end(310, 150);
    nextFrame(app);
    expect(gestures.isTouching.value).toBe(false);

    start();
    touch(canvas, 'pointerdown', 3, 460, 150);
    touch(view, 'pointermove', 3, 385, 150);
    touch(view, 'pointermove', 3, 535, 150);
    nextFrame(app);
    expect(onGesture.mock.calls.slice(-2)).toEqual([
      [{ type: 'pinch', x: expect.closeTo(125), y: 100, scale: expect.closeTo(0.5) }],
      [{ type: 'spread', x: expect.closeTo(175), y: 100, scale: expect.closeTo(1.5) }],
    ]);
    touch(view, 'pointercancel', 3, 535, 150);
    touch(view, 'pointercancel', 2, 310, 150);
    nextFrame(app);
    expect(gestures.lastGesture.value).toBeNull();
    expect(gestures.isTouching.value).toBe(false);
    expect(vi.getTimerCount()).toBe(initialTimers);
    app.destroy();
  } finally {
    vi.useRealTimers();
  }
});

class Target extends GameObject<Graphics> {
  readonly pointer = injectPointer();

  constructor() {
    super(new Graphics().rect(0, 0, 70, 70).fill('red'));
    this.display.position.set(40, 50);
    this.display.scale.set(2);
  }
}

test('does not tap when an object follows a long drag', async () => {
  const { mount } = mountFixture();
  const app = await createApp<{ play: undefined }>({ mount });
  const boundary = new EventBoundary(app.pixi.stage);
  const tap = vi.fn();
  let target: Target | undefined;

  class Play extends Scene {
    override onInit() {
      const follower = this.add(Target);

      target = follower;
      follower.pointer.onTap(tap);
      follower.pointer.onDrag(({ phase, x }) => {
        if (phase === 'move') {
          follower.display.x += (x - 10) * follower.display.scale.x;
        }
      });
    }
  }

  app.scenes.register('play', Play);

  await transition(app, app.scenes.goTo('play'));

  pixiPointer(boundary, 'pointerdown', 1, 60, 74);
  nextFrame(app);

  for (let x = 64; x <= 124; x += 4) {
    pixiPointer(boundary, 'pointermove', 1, x, 74);
    nextFrame(app);
  }

  pixiPointer(boundary, 'pointerup', 1, 124, 74);
  nextFrame(app);
  expect(target!.display.x).toBe(104);
  expect(target!.pointer.pressed.value).toBe(false);
  expect(tap).not.toHaveBeenCalled();
  app.destroy();
});

test('taps a scaled object when movement stays within the logical viewport tolerance', async () => {
  const { mount } = mountFixture(800, 300, 2);
  const app = await createApp<{ play: undefined }>({ mount, viewport: { mode: 'fit', width: 320, height: 200 } });
  const boundary = new EventBoundary(app.pixi.stage);
  const tap = vi.fn();

  class Play extends Scene {
    override onInit() {
      const target = this.add(Target);

      target.display.scale.set(0.25);
      target.pointer.onTap(tap);
    }
  }

  app.scenes.register('play', Play);

  await transition(app, app.scenes.goTo('play'));

  pixiPointer(boundary, 'pointerdown', 1, 226, 81);
  pixiPointer(boundary, 'pointermove', 1, 231, 81);
  pixiPointer(boundary, 'pointerup', 1, 231, 81);
  nextFrame(app);
  expect(tap).toHaveBeenCalledExactlyOnceWith({
    pointerId: 1,
    x: expect.closeTo(88 / 3),
    y: expect.closeTo(16),
    viewport: { x: expect.closeTo(142 / 3), y: expect.closeTo(54) },
  });
  app.destroy();
});

test('queues local pointer coordinates, captures outside movement, cancels, and balances scoped listeners', async () => {
  const { mount, view, document } = mountFixture();
  const app = await createApp<{ play: undefined }>({ mount });
  const windowAdd = vi.spyOn(view, 'addEventListener');
  const windowRemove = vi.spyOn(view, 'removeEventListener');
  const documentAdd = vi.spyOn(document, 'addEventListener');
  const documentRemove = vi.spyOn(document, 'removeEventListener');
  const canvasAdd = vi.spyOn(app.pixi.canvas, 'addEventListener');
  const canvasRemove = vi.spyOn(app.pixi.canvas, 'removeEventListener');
  const boundary = new EventBoundary(app.pixi.stage);
  const taps = vi.fn();
  const drags = vi.fn();
  const scopedTap = vi.fn();
  const scoped = new Scope();
  let target: Target | undefined;

  class Play extends Scene {
    override onInit() {
      target = this.add(Target);
      target.pointer.onTap(taps);
      target.pointer.onDrag(drags);
      scoped.run(() => target?.pointer.onTap(scopedTap));
    }
  }

  expect([windowAdd, documentAdd, canvasAdd].map((spy) => spy.mock.calls.length)).toEqual([0, 0, 0]);
  app.scenes.register('play', Play);

  await transition(app, app.scenes.goTo('play'));

  const display = target!.display;

  pixiPointer(boundary, 'pointermove', 1, 60, 74);
  pixiPointer(boundary, 'pointerdown', 1, 60, 74);
  pixiPointer(boundary, 'pointerup', 1, 60, 74);
  expect(taps).not.toHaveBeenCalled();
  scoped.dispose();
  nextFrame(app);
  expect(taps).toHaveBeenCalledExactlyOnceWith({ x: 10, y: 12, pointerId: 1, viewport: { x: 60, y: 74 } });
  expect(scopedTap).not.toHaveBeenCalled();
  expect(target!.pointer.hovered.value).toBe(true);
  expect(target!.pointer.pressed.value).toBe(false);

  pixiPointer(boundary, 'pointerdown', 1, 60, 74);
  pixiPointer(boundary, 'pointermove', 1, 220, 210);
  nextFrame(app);
  expect(drags).toHaveBeenLastCalledWith({ phase: 'move', x: 90, y: 80, pointerId: 1, viewport: { x: 220, y: 210 } });
  expect(target!.pointer.hovered.value).toBe(false);
  expect(target!.pointer.pressed.value).toBe(true);
  pixiPointer(boundary, 'pointerupoutside', 1, 220, 210);
  nextFrame(app);
  expect(drags).toHaveBeenLastCalledWith({ phase: 'end', x: 90, y: 80, pointerId: 1, viewport: { x: 220, y: 210 } });
  expect(taps).toHaveBeenCalledOnce();

  pixiPointer(boundary, 'pointerdown', 2, 60, 74);
  touch(view, 'pointercancel', 2, 60, 74);
  nextFrame(app);
  expect(drags).toHaveBeenLastCalledWith({ phase: 'cancel', x: 10, y: 12, pointerId: 2, viewport: { x: 60, y: 74 } });
  expect(target!.pointer.pressed.value).toBe(false);

  target!.scope.dispose();
  expect(display.eventNames()).toEqual([]);
  expect(windowAdd).toHaveBeenCalled();
  expect(documentAdd).toHaveBeenCalled();
  expect(canvasAdd).toHaveBeenCalled();
  expect(windowRemove.mock.calls).toEqual([...windowAdd.mock.calls].reverse());
  expect(documentRemove.mock.calls).toEqual(documentAdd.mock.calls);
  expect(canvasRemove.mock.calls).toEqual(canvasAdd.mock.calls);
  app.destroy();
});

test('shares non-modal input, routes only to the top during a modal, and drops stale Pixi paths', async () => {
  const { mount, view } = mountFixture();
  const app = await createApp<{ base: undefined; overlay: undefined; hud: undefined }>({ mount });
  const boundary = new EventBoundary(app.pixi.stage);
  const layers: Layer[] = [];
  const appKeyboard = app.injector.get<Input>(Input).keyboard;
  const keyLog = vi.fn();
  const rawOutside = vi.fn();
  const rawDown = vi.fn();

  class Layer extends Scene {
    readonly inputView = inject(Input);
    readonly keyboard = this.inputView.keyboard;
    readonly held = this.keyboard.isHeld('ArrowRight');
    readonly down = this.keyboard.onDown((code) => keyLog(this, code));
    readonly gestures = this.inputView.gestures;

    target?: Target;

    override onInit() {
      layers.push(this);

      if (!(layers.length === 1)) {
        return;
      }

      this.target = this.add(Target);
      this.target.display.on('pointerupoutside', rawOutside);
      this.target.display.on('pointerdown', rawDown);
    }
  }

  app.scenes.register('base', Layer);
  app.scenes.register('overlay', Layer);
  app.scenes.register('hud', Layer);

  await transition(app, app.scenes.goTo('base'));

  const [base] = layers;
  const canvas = app.pixi.canvas;

  await transition(app, app.scenes.push('hud'));

  const hud = layers[1];

  key(canvas, 'keydown', 'ArrowRight');
  touch(canvas, 'pointerdown', 2, 50, 60);
  pixiPointer(boundary, 'pointerdown', 1, 60, 74);
  nextFrame(app);
  expect(base.held.value && hud.held.value && appKeyboard.isHeld('ArrowRight').value).toBe(true);
  expect(base.target?.pointer.pressed.value).toBe(true);
  expect(base.gestures.isTouching.value).toBe(true);

  key(canvas, 'keydown', 'KeyA');

  await transition(app, app.scenes.push('overlay', undefined, { modal: true }));

  const modal = layers[2];

  expect(base.held.value || hud.held.value || appKeyboard.isHeld('ArrowRight').value).toBe(false);
  expect(base.target?.pointer.pressed.value).toBe(false);
  expect(base.gestures.isTouching.value).toBe(false);
  expect(keyLog.mock.calls.map(([, code]) => code)).toEqual(['ArrowRight', 'ArrowRight']);
  pixiPointer(boundary, 'pointerupoutside', 1, 300, 300);
  pixiPointer(boundary, 'pointerdown', 1, 60, 74);
  key(canvas, 'keydown', 'ArrowRight', { repeat: true });
  key(canvas, 'keyup', 'ArrowRight');
  key(canvas, 'keydown', 'KeyB');
  touch(canvas, 'pointerdown', 3, 50, 60);
  touch(view, 'pointerup', 3, 50, 60);
  nextFrame(app);
  expect(rawOutside).not.toHaveBeenCalled();
  expect(rawDown).toHaveBeenCalledOnce();
  expect(keyLog).toHaveBeenLastCalledWith(modal, 'KeyB');
  expect(base.gestures.lastGesture.value).toBeNull();
  expect(hud.gestures.lastGesture.value).toBeNull();
  expect(modal.gestures.lastGesture.value?.type).toBe('tap');

  await transition(app, app.scenes.push('hud'));

  const top = layers[3];

  key(canvas, 'keydown', 'KeyC');
  nextFrame(app);
  expect(keyLog).toHaveBeenLastCalledWith(top, 'KeyC');
  expect(modal.keyboard.isHeld('KeyB').value).toBe(false);

  await transition(app, app.scenes.pop());

  await transition(app, app.scenes.pop());

  pixiPointer(boundary, 'pointerdown', 1, 60, 74);
  key(canvas, 'keydown', 'ArrowRight');
  nextFrame(app);
  expect(rawDown).toHaveBeenCalledTimes(2);
  expect(base.held.value && hud.held.value).toBe(true);
  app.destroy();
});

test('virtual gamepad clamps axes and tracks simultaneous joystick and button pointers', async () => {
  const { mount, view } = mountFixture();
  const app = await createApp<{ play: undefined }>({ mount });
  const boundary = new EventBoundary(app.pixi.stage);
  let gamepad: VirtualGamepad | undefined;

  class Play extends Scene {
    override onInit() {
      gamepad = this.add(VirtualGamepad, { inputs: { x: 50, y: 80, joystickSize: 100, buttonSize: 60 } });
    }
  }

  app.scenes.register('play', Play);

  await transition(app, app.scenes.goTo('play'));

  expect(gamepad!.direction.value).toEqual({ x: 0, y: 0, angle: 0, magnitude: 0 });
  expect(gamepad!.buttonsPressed.value.size).toBe(0);
  pixiPointer(boundary, 'pointerdown', 5, 261, 110);
  pixiPointer(boundary, 'pointerdown', 6, 192, 179);
  pixiPointer(boundary, 'pointerdown', 7, 261, 179);
  nextFrame(app);
  expect([...gamepad!.buttonsPressed.value]).toEqual(['jump', 'action1', 'action2']);
  pixiPointer(boundary, 'pointerup', 5, 261, 110);
  pixiPointer(boundary, 'pointerup', 6, 192, 179);
  pixiPointer(boundary, 'pointerup', 7, 261, 179);
  pixiPointer(boundary, 'pointerdown', 2, 100, 130);
  pixiPointer(boundary, 'pointermove', 2, 170, 130);
  pixiPointer(boundary, 'pointerdown', 3, 192, 110);
  pixiPointer(boundary, 'pointerdown', 4, 192, 110);
  nextFrame(app);
  expect(gamepad!.direction.value).toEqual({ x: 1, y: 0, angle: 0, magnitude: 1 });
  expect([...gamepad!.buttonsPressed.value]).toEqual(['fire']);
  pixiPointer(boundary, 'pointerup', 3, 192, 110);
  touch(view, 'pointercancel', 2, 170, 130);
  nextFrame(app);
  expect(gamepad!.direction.value).toEqual({ x: 0, y: 0, angle: 0, magnitude: 0 });
  expect([...gamepad!.buttonsPressed.value]).toEqual(['fire']);
  gamepad!.destroy();
  gamepad!.destroy();
  expect(gamepad!.display.parent).toBeNull();
  expect(gamepad!.buttonsPressed.value.size).toBe(0);
  app.destroy();
});

test('balances all window, document and canvas listeners after scene exit and app destruction', async () => {
  const { mount, view, document } = mountFixture();

  Object.assign(view, { DeviceMotionEvent: {} });

  const windowOn = vi.spyOn(view, 'addEventListener');
  const windowOff = vi.spyOn(view, 'removeEventListener');
  const documentOn = vi.spyOn(document, 'addEventListener');
  const documentOff = vi.spyOn(document, 'removeEventListener');
  const app = await createApp<{ play: undefined; empty: undefined }>({ mount });
  const canvasOn = vi.spyOn(app.pixi.canvas, 'addEventListener');
  const canvasOff = vi.spyOn(app.pixi.canvas, 'removeEventListener');
  const appInput = app.injector.get<Input>(Input);

  expect(appInput.motion.isSupported).toBe(true);
  expect(windowOn.mock.calls.map(([event]) => event)).toEqual(['resize', 'orientationchange']);
  expect(canvasOn).not.toHaveBeenCalled();
  expect(documentOn.mock.calls.map(([event]) => event)).toEqual(['visibilitychange']);
  const viewportListeners = [...windowOn.mock.calls];
  const renderVisibilityListener = documentOn.mock.calls[0];

  windowOn.mockClear();
  documentOn.mockClear();

  class Play extends Scene {
    private readonly devices = inject(Input);

    override onInit(): void {
      this.devices.keyboard.isHeld('KeyA');
      this.devices.gestures.onGesture(() => undefined, this.scope);
      expect(this.devices.motion.start()).toBe(true);
      this.add(Target);
    }
  }

  app.scenes.register('play', Play);
  app.scenes.register('empty', Scene);

  await transition(app, app.scenes.goTo('play'));

  expect(windowOn.mock.calls.length).toBeGreaterThan(0);
  expect(documentOn.mock.calls.length).toBeGreaterThan(0);
  expect(canvasOn.mock.calls.length).toBeGreaterThan(0);

  await transition(app, app.scenes.goTo('empty'));

  const targets = [
    [windowOn, windowOff],
    [documentOn, documentOff],
    [canvasOn, canvasOff],
  ] as const;

  for (const [add, remove] of targets) {
    expect(remove.mock.calls).toHaveLength(add.mock.calls.length);

    for (const call of add.mock.calls) {
      expect(remove).toHaveBeenCalledWith(...call);
    }

    add.mockClear();
    remove.mockClear();
  }

  appInput.keyboard.isHeld('Space');
  appInput.gestures.onGesture(() => undefined);
  expect(appInput.motion.start()).toBe(true);
  app.destroy();
  app.destroy();

  for (const [add, remove] of targets) {
    expect(add.mock.calls.length).toBeGreaterThan(0);
    expect(remove.mock.calls).toHaveLength(add.mock.calls.length + (add === windowOn ? viewportListeners.length : 1));

    for (const call of add.mock.calls) {
      expect(remove).toHaveBeenCalledWith(...call);
    }
  }

  for (const call of viewportListeners) {
    expect(windowOff).toHaveBeenCalledWith(...call);
  }

  expect(documentOff).toHaveBeenCalledWith(...renderVisibilityListener);
  expect(canvasOff).toHaveBeenCalledWith('webglcontextrestored', expect.any(Function));
});

test('preserves capture order across devices and defers input captured during publication', async () => {
  const { mount, view } = mountFixture();
  const app = await createApp<{ play: undefined }>({ mount });
  const reference = new EventBoundary(app.pixi.stage);
  const canvas = app.pixi.canvas;
  const published: string[] = [];

  class Play extends Scene {
    private readonly devices = inject(Input);

    override onInit() {
      const target = this.add(Target);

      target.pointer.onTap(() => published.push('tap'));
      target.pointer.onDrag(({ phase }) => published.push(phase));
      this.devices.gestures.onGesture(() => published.push('gesture'), this.scope);
      this.devices.keyboard.onDown((code) => {
        published.push(code);

        if (code === 'KeyA') {
          key(canvas, 'keydown', 'KeyB');
        }
      }, this.scope);
      this.devices.keyboard.onUp(() => published.push('up'), this.scope);
    }

    override onUpdate() {
      published.push('update');
    }
  }

  app.scenes.register('play', Play);

  await transition(app, app.scenes.goTo('play'));

  published.length = 0;
  key(canvas, 'keydown', 'KeyA');
  pixiPointer(reference, 'pointerdown', 1, 60, 74);
  touch(canvas, 'pointerdown', 2, 80, 80);
  key(canvas, 'keyup', 'KeyA');
  pixiPointer(reference, 'pointerup', 1, 60, 74);
  touch(view, 'pointerup', 2, 80, 80);
  nextFrame(app);
  expect(published).toEqual(['KeyA', 'start', 'up', 'end', 'tap', 'gesture', 'update']);
  nextFrame(app);
  expect(published.slice(-2)).toEqual(['KeyB', 'update']);
  app.destroy();
});
