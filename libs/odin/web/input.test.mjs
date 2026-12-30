import assert from 'node:assert/strict';
import test from 'node:test';

import { createInput } from './input.mjs';

function setup({ sensors = {}, region = false, previewWheel } = {}) {
  const view = Object.assign(new EventTarget(), sensors);
  const canvas = Object.assign(new EventTarget(), {
    ownerDocument: { defaultView: view },
    style: {},
  });
  const button = {};
  const abort = new AbortController();
  const controls = { entry: (target) => (target === button ? { region } : undefined) };
  const surface = { left: 10, top: 20, width: 200, height: 100 };
  const input = createInput(canvas, {
    signal: abort.signal,
    surface,
    controls,
    previewWheel,
  });

  return { view, canvas, button, input, abort };
}

function key(view, target, type, options) {
  const event = Object.assign(new Event(type, { cancelable: true }), options);

  Object.defineProperty(event, 'target', { value: target });
  view.dispatchEvent(event);

  return event.defaultPrevented;
}

function read(input) {
  const words = new Float64Array(9);

  return input.consume(words, 0) ? [...words] : undefined;
}

test('focused surfaces share release edges while preserving native button activation', () => {
  const { view, canvas, button, input, abort } = setup();

  assert.deepEqual(read(input).slice(0, 2), [5, 0]);
  assert.equal(key(view, canvas, 'keydown', { code: 'ArrowLeft' }), true);
  assert.equal(key(view, canvas, 'keydown', { code: 'ArrowLeft', repeat: true }), true);
  assert.equal(key(view, button, 'keydown', { code: 'Enter' }), false);
  assert.equal(key(view, button, 'keydown', { code: 'Enter', repeat: true }), true);
  assert.equal(key(view, button, 'keydown', { code: 'Space', repeat: true }), true);
  assert.equal(key(view, button, 'keydown', { code: 'Tab', repeat: true }), false);
  assert.equal(key(view, button, 'keydown', { code: 'ArrowUp', altKey: true }), false);
  assert.equal(key(view, button, 'keyup', { code: 'ArrowLeft' }), false);
  assert.equal(key(view, canvas, 'keydown', { code: 'KeyA', isComposing: true }), false);
  assert.deepEqual(read(input).slice(0, 4), [1, 1, 80, 0]);
  assert.deepEqual(read(input).slice(0, 4), [1, 1, 82, 1]);
  assert.deepEqual(read(input).slice(0, 4), [1, 0, 80, 0]);
  assert.equal(read(input), undefined);
  abort.abort();
  assert.equal(key(view, canvas, 'keydown', { code: 'ArrowLeft' }), false);
  assert.equal(read(input), undefined);
});

test('permission is explicit, retryable and rejects results after abort', async () => {
  let calls = 0;
  let resolvePermission;
  const deferred = new Promise((resolve) => {
    resolvePermission = resolve;
  });
  const { view, input, abort } = setup({
    sensors: {
      DeviceMotionEvent: {
        requestPermission() {
          calls++;

          return calls === 1 ? Promise.reject(new Error('Requires a user gesture')) : deferred;
        },
      },
    },
  });

  assert.deepEqual(read(input).slice(0, 2), [5, 1]);
  input.syncMotion(true, 0);
  view.dispatchEvent(new Event('devicemotion'));
  assert.equal(read(input), undefined);
  assert.equal(calls, 0);
  const denied = await input.requestMotionPermission();

  assert.equal(denied, false);
  assert.deepEqual(read(input).slice(0, 2), [5, 3]);

  const pending = input.requestMotionPermission();

  assert.equal(input.requestMotionPermission(), pending);
  abort.abort();
  resolvePermission('granted');
  const afterAbort = await pending;

  assert.equal(afterAbort, false);
  assert.equal(read(input), undefined);
});

test('sensor events publish a copy and stop with the sampling session', () => {
  const { view, input, abort } = setup({ sensors: { DeviceOrientationEvent: {} } });

  assert.deepEqual(read(input).slice(0, 2), [5, 2]);
  input.syncMotion(true, 3);

  const event = Object.assign(new Event('deviceorientation'), { alpha: 2, beta: 4, gamma: null });

  view.dispatchEvent(event);
  event.alpha = 200;
  assert.deepEqual(read(input).slice(0, 6), [4, 3, 3, 2, 4, NaN]);
  input.syncMotion(false, 4);
  view.dispatchEvent(event);
  assert.equal(read(input), undefined);
  abort.abort();
});

test('forwards scroll repeats and reserves repeated Tab for native controls', () => {
  const { view, button, input, abort } = setup({ region: true });

  read(input);
  assert.equal(key(view, button, 'keydown', { code: 'ArrowDown', repeat: true }), true);
  assert.equal(key(view, button, 'keydown', { code: 'PageDown', repeat: true }), true);
  assert.equal(key(view, button, 'keydown', { code: 'Tab', repeat: true }), false);
  assert.deepEqual(read(input).slice(0, 5), [1, 1, 81, 0, 1]);
  assert.deepEqual(read(input).slice(0, 5), [1, 1, 78, 0, 1]);
  assert.equal(read(input), undefined);
  abort.abort();
});

test('cancels eligible wheel defaults and still queues normalized deltas', () => {
  const { canvas, input, abort } = setup({
    previewWheel: (x, y, delta, pages) => x === 20 && y === 30 && delta === 32 && !pages,
  });

  read(input);
  assert.equal(wheel(canvas, { clientX: 30, clientY: 50, deltaMode: 1, deltaY: 2 }), true);
  assert.equal(wheel(canvas, { clientX: 30, clientY: 50, deltaMode: 1, deltaY: 2, ctrlKey: true }), false);
  assert.equal(wheel(canvas, { clientX: 30, clientY: 50, deltaMode: 1, deltaY: 2, deltaX: 3 }), false);
  assert.equal(wheel(canvas, { clientX: 40, clientY: 50, deltaMode: 1, deltaY: 2 }), false);
  assert.deepEqual(read(input), [6, 0, 0, 20, 30, 0, 32, 200, 100]);
  abort.abort();
});

function wheel(canvas, options) {
  const event = Object.assign(new Event('wheel', { cancelable: true }), { deltaX: 0, ctrlKey: false }, options);

  canvas.dispatchEvent(event);

  return event.defaultPrevented;
}

test('Space, Enter and Tab releases reach the game after moving to a native button', async (t) => {
  for (const [code, usage] of [
    ['Space', 44],
    ['Enter', 40],
    ['NumpadEnter', 88],
    ['Tab', 43],
  ]) {
    await t.test(code, () => {
      const { view, canvas, button, input, abort } = setup();

      read(input);
      key(view, canvas, 'keydown', { code });
      assert.deepEqual(read(input)?.slice(0, 3), [1, 1, usage]);
      assert.equal(key(view, button, 'keyup', { code }), false);
      assert.deepEqual(read(input)?.slice(0, 3), [1, 0, usage]);
      abort.abort();
    });
  }
});

test('focused canvas queues navigation keys without scrolling the page', () => {
  const { view, canvas, input, abort } = setup();

  read(input);
  for (const [code, usage] of [
    ['PageUp', 75],
    ['PageDown', 78],
    ['Home', 74],
    ['End', 77],
  ]) {
    assert.equal(key(view, canvas, 'keydown', { code, repeat: true }), true, code);
    assert.deepEqual(read(input).slice(0, 5), [1, 1, usage, 0, 1]);
    assert.equal(key(view, canvas, 'keyup', { code }), false);
    assert.deepEqual(read(input).slice(0, 3), [1, 0, usage]);
  }
  abort.abort();
});

test('Select queues the USB keyboard Select usage', () => {
  const { view, canvas, input, abort } = setup();

  read(input);
  key(view, canvas, 'keydown', { code: 'Select' });
  assert.deepEqual(read(input).slice(0, 3), [1, 1, 119]);
  abort.abort();
});
