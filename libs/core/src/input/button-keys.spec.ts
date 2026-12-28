import { expect, test, vi } from 'vitest';

import { mountFixture, nextFrame } from '../../test/app-fixture';
import { Button, createApp, inject, Input, Scene, signal } from '../index';

function sendKey(
  mount: HTMLElement,
  target: EventTarget,
  type: 'keydown' | 'keyup',
  code: string,
  init: KeyboardEventInit = {},
): Event {
  const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { code, ...init });

  target.dispatchEvent(event);
  // Simulate bubbling through the mount with the original event target.
  Object.defineProperty(event, 'target', { value: target });
  mount.dispatchEvent(event);

  return event;
}

async function start(shareButtonKeys?: boolean) {
  const fixture = mountFixture();
  const { mount } = fixture;
  const app = await createApp<{ play: undefined }>({ mount, shareButtonKeys });
  const keyboard = app.injector.get<Input>(Input).keyboard;
  const disabled = signal(false);
  let first!: Button;

  class Play extends Scene {
    override onInit() {
      first = this.add(Button, { inputs: { label: 'First', disabled, onTap: () => undefined } });
      this.add(Button, { inputs: { label: 'Second', x: 180, onTap: () => undefined } });
    }
  }

  app.scenes.register('play', Play);
  const opening = app.scenes.goTo('play');

  nextFrame(app);

  await opening;

  const [button, next] = fixture.canvases[0].after.mock.calls[0][0].children;

  return { ...fixture, app, keyboard, button, next, first, disabled, canvas: app.pixi.canvas };
}

test.each([undefined, false])('keeps keyboard input canvas-only with shareButtonKeys=%s', async (option) => {
  const { app, button, canvas, keyboard, mount } = await start(option);
  const held = keyboard.isHeld('ArrowRight');
  const down = vi.fn();

  keyboard.onDown(down);

  canvas.focus();
  expect(sendKey(mount, canvas, 'keydown', 'ArrowRight').defaultPrevented).toBe(true);
  nextFrame(app);
  expect(held.value).toBe(true);

  button.focus();
  expect(sendKey(mount, button, 'keydown', 'ArrowLeft').defaultPrevented).toBe(false);
  nextFrame(app);
  expect(held.value).toBe(false);
  expect(down).toHaveBeenCalledExactlyOnceWith('ArrowRight');
  app.destroy();
});

test('shares button-focused keys with the canvas policies for scrolling, modifiers, repeats and composition', async () => {
  const { app, button, keyboard, mount, document } = await start(true);
  const down = vi.fn();
  const up = vi.fn();

  keyboard.onDown(down);
  keyboard.onUp(up);
  button.focus();
  expect(document.activeElement).toBe(button);

  expect(sendKey(mount, button, 'keydown', 'ArrowRight').defaultPrevented).toBe(true);
  expect(sendKey(mount, button, 'keydown', 'ArrowRight', { repeat: true }).defaultPrevented).toBe(true);
  sendKey(mount, button, 'keyup', 'ArrowRight');
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
    expect(sendKey(mount, button, 'keydown', 'ArrowLeft', { [modifier]: true }).defaultPrevented).toBe(false);
    sendKey(mount, button, 'keyup', 'ArrowLeft');
  }
  expect(sendKey(mount, button, 'keydown', 'ArrowUp', { isComposing: true }).defaultPrevented).toBe(false);
  nextFrame(app);
  const shared = [['ArrowRight'], ...Array.from({ length: 4 }, () => ['ArrowLeft'])];

  expect(down.mock.calls).toEqual(shared);
  expect(up.mock.calls).toEqual(shared);

  down.mockClear();
  up.mockClear();
  for (const code of ['Enter', 'NumpadEnter', 'Space', 'Tab']) {
    expect(sendKey(mount, button, 'keydown', code).defaultPrevented).toBe(false);
    sendKey(mount, button, 'keyup', code);
  }
  for (const key of ['Enter', 'NumpadEnter', ' ', 'Space', 'Spacebar', 'Tab']) {
    expect(sendKey(mount, button, 'keydown', 'ArrowDown', { key }).defaultPrevented).toBe(false);
    sendKey(mount, button, 'keyup', 'ArrowDown', { key });
  }
  nextFrame(app);
  expect(down).not.toHaveBeenCalled();
  expect(up).not.toHaveBeenCalled();
  app.destroy();
});

test('holds keys across app focus moves and releases them on either surface', async () => {
  const { app, button, next, canvas, keyboard, mount } = await start(true);
  const up = vi.fn();

  keyboard.onUp(up);
  const held = keyboard.isHeld('ArrowRight');

  canvas.focus();
  sendKey(mount, canvas, 'keydown', 'ArrowRight');
  for (const target of [button, next, canvas, button]) {
    target.focus();
    nextFrame(app);
    expect(held.value).toBe(true);
  }
  sendKey(mount, button, 'keyup', 'ArrowRight');
  nextFrame(app);
  expect(held.value).toBe(false);
  expect(up).toHaveBeenLastCalledWith('ArrowRight');

  sendKey(mount, button, 'keydown', 'ArrowRight');
  canvas.focus();
  nextFrame(app);
  expect(held.value).toBe(true);
  sendKey(mount, canvas, 'keyup', 'ArrowRight');
  nextFrame(app);
  expect(held.value).toBe(false);
  expect(up).toHaveBeenCalledTimes(2);

  for (const code of ['Enter', 'NumpadEnter', 'Space', 'Tab']) {
    canvas.focus();
    sendKey(mount, canvas, 'keydown', code);
    button.focus();
    sendKey(mount, button, 'keyup', code);
    nextFrame(app);
    expect(keyboard.isHeld(code).value).toBe(false);
    expect(up).toHaveBeenLastCalledWith(code);
  }
  app.destroy();
});

test.each(['hidden', 'disabled', 'removed'])('retains held keys when a focused button is %s', async (change) => {
  const { app, button, canvas, disabled, document, first, keyboard, mount } = await start(true);
  const held = keyboard.isHeld('ArrowRight');

  button.focus();
  sendKey(mount, button, 'keydown', 'ArrowRight');
  nextFrame(app);

  if (change === 'hidden') {
    first.display.visible = false;
  } else if (change === 'disabled') {
    disabled.value = true;
  } else {
    first.destroy();
  }

  nextFrame(app);
  expect(document.activeElement).toBe(canvas);
  expect(held.value).toBe(true);
  sendKey(mount, canvas, 'keyup', 'ArrowRight');
  nextFrame(app);
  expect(held.value).toBe(false);
  app.destroy();
});

test('clears held keys on outside focus, window blur and page hide', async () => {
  const { app, button, keyboard, mount, document, view } = await start(true);
  const outside = document.createElement('button');
  const held = keyboard.isHeld('ArrowRight');
  const up = vi.fn();

  keyboard.onUp(up);

  for (const leave of [
    () => outside.focus(),
    () => view.dispatchEvent(new Event('blur')),
    () => {
      document.hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    },
  ]) {
    button.focus();
    sendKey(mount, button, 'keydown', 'ArrowRight');
    nextFrame(app);
    expect(held.value).toBe(true);
    leave();
    expect(sendKey(mount, outside, 'keydown', 'ArrowRight').defaultPrevented).toBe(false);
    nextFrame(app);
    expect(held.value).toBe(false);
  }
  expect(up).not.toHaveBeenCalled();
  app.destroy();
});

test('shares keys only with the app that owns the focused overlay', async () => {
  const { app, button, canvases, keyboard, mount } = await start(true);
  const other = await createApp<{ play: undefined }>({ mount, shareButtonKeys: true });
  const otherKeyboard = other.injector.get<Input>(Input).keyboard;
  const ownHeld = keyboard.isHeld('KeyA');
  const otherHeld = otherKeyboard.isHeld('KeyA');

  class Other extends Scene {
    override onInit() {
      this.add(Button, { inputs: { label: 'Other', onTap: () => undefined } });
    }
  }

  other.scenes.register('play', Other);
  const opening = other.scenes.goTo('play');

  nextFrame(other);

  await opening;

  const [otherButton] = canvases[1].after.mock.calls[0][0].children;

  button.focus();
  sendKey(mount, button, 'keydown', 'KeyA');
  nextFrame(app);
  nextFrame(other);
  expect([ownHeld.value, otherHeld.value]).toEqual([true, false]);
  otherButton.focus();
  sendKey(mount, otherButton, 'keydown', 'KeyA');
  nextFrame(app);
  nextFrame(other);
  expect([ownHeld.value, otherHeld.value]).toEqual([false, true]);
  other.destroy();
  app.destroy();
});

test('routes shared keys to the modal and removes scoped overlay listeners on exit and destruction', async () => {
  const { canvases, document, mount } = mountFixture();
  const add = vi.spyOn(mount, 'addEventListener');
  const remove = vi.spyOn(mount, 'removeEventListener');
  const app = await createApp<{ base: undefined; modal: undefined }>({ mount, shareButtonKeys: true });
  const baseDown = vi.fn();
  const modalDown = vi.fn();
  const appDown = vi.fn();

  app.injector.get<Input>(Input).keyboard.onDown(appDown);

  class Base extends Scene {
    private readonly keyboard = inject(Input).keyboard;

    override onInit() {
      this.keyboard.onDown(baseDown, this.scope);
      this.add(Button, { inputs: { label: 'Base', onTap: () => undefined } });
    }
  }

  class Modal extends Scene {
    private readonly keyboard = inject(Input).keyboard;

    override onInit() {
      this.keyboard.onDown(modalDown, this.scope);
      this.add(Button, { inputs: { label: 'Modal', onTap: () => undefined } });
    }
  }

  app.scenes.register('base', Base);
  app.scenes.register('modal', Modal);
  const baseOpening = app.scenes.goTo('base');

  nextFrame(app);

  await baseOpening;

  const overlay = canvases[0].after.mock.calls[0][0];
  const [base] = overlay.children;

  base.focus();
  const modalOpening = app.scenes.push('modal', undefined, { modal: true });

  nextFrame(app);

  await modalOpening;

  const [modal] = overlay.children;

  expect(base.hidden).toBe(true);
  expect(document.activeElement).toBe(app.pixi.canvas);
  base.focus();
  expect(document.activeElement).toBe(app.pixi.canvas);
  sendKey(mount, base, 'keydown', 'KeyA');
  modal.focus();
  sendKey(mount, modal, 'keydown', 'KeyB');
  nextFrame(app);
  expect(baseDown).not.toHaveBeenCalled();
  expect(appDown).not.toHaveBeenCalled();
  expect(modalDown).toHaveBeenCalledExactlyOnceWith('KeyB');

  const closing = app.scenes.pop();

  nextFrame(app);

  await closing;

  expect(remove.mock.calls.map(([type]) => type).sort()).toEqual(['blur', 'keydown', 'keyup']);
  expect(document.activeElement).toBe(app.pixi.canvas);
  base.focus();
  sendKey(mount, base, 'keydown', 'KeyC');
  nextFrame(app);
  expect(baseDown).toHaveBeenCalledExactlyOnceWith('KeyC');
  expect(appDown).toHaveBeenCalledExactlyOnceWith('KeyC');
  app.destroy();
  expect(remove.mock.calls).toHaveLength(add.mock.calls.length);
  for (const call of add.mock.calls) {
    expect(remove).toHaveBeenCalledWith(...call);
  }
  expect(sendKey(mount, base, 'keydown', 'ArrowRight').defaultPrevented).toBe(false);
});
