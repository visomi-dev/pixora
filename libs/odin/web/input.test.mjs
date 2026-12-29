import assert from 'node:assert/strict';
import test from 'node:test';

import { createInput } from './input.mjs';

function setup({ sensors = {}, shareButtonKeys = false } = {}) {
  const view = Object.assign(new EventTarget(), sensors);
  const canvas = Object.assign(new EventTarget(), {
    ownerDocument: { defaultView: view },
    style: {},
  });
  const button = {};
  const abort = new AbortController();
  const input = createInput(canvas, [button], { signal: abort.signal, shareButtonKeys, surface: {} });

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
  const { view, canvas, button, input, abort } = setup({ shareButtonKeys: true });

  assert.deepEqual(read(input).slice(0, 2), [5, 0]);
  assert.equal(key(view, canvas, 'keydown', { code: 'ArrowLeft' }), true);
  assert.equal(key(view, canvas, 'keydown', { code: 'ArrowLeft', repeat: true }), true);
  assert.equal(key(view, button, 'keydown', { code: 'Enter' }), false);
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
