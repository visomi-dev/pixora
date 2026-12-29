import assert from 'node:assert/strict';
import test from 'node:test';

import { createTextures } from './textures.mjs';

test('releases a managed upload and uploads a different image at the same address', () => {
  const { gl, deleted, uploaded } = fakeGl();
  const textures = createTextures(gl);
  const words = [0, 1, 1, 1, 0];
  const bytes = Uint8Array.of(255, 0, 0, 255);

  assert.equal(textures.use(42, words, 0, bytes, true), true);
  assert.equal(textures.use(42, words, 0, bytes, true), false);
  assert.deepEqual(uploaded, [[255, 0, 0, 255]]);
  textures.release(42);
  assert.deepEqual(deleted, [1]);
  bytes.set([0, 0, 255, 255]);
  assert.equal(textures.use(42, words, 0, bytes, true), true);
  assert.deepEqual(uploaded, [
    [255, 0, 0, 255],
    [0, 0, 255, 255],
  ]);
  textures.destroy();
  assert.deepEqual(deleted, [1, 2]);
});

test('uploads a new GPU copy after restoration and keeps the original unload registration', () => {
  const { gl, deleted, uploaded } = fakeGl();
  const textures = createTextures(gl);
  const words = [0, 1, 1, 1, 0];
  const bytes = Uint8Array.of(2, 3, 5, 255);

  assert.equal(textures.use(42, words, 0, bytes, true), true);
  textures.restore();
  assert.equal(textures.use(42, words, 0, bytes, true), false);
  assert.deepEqual(uploaded, [
    [2, 3, 5, 255],
    [2, 3, 5, 255],
  ]);
  textures.release(42);
  assert.deepEqual(deleted, [2]);
});

function fakeGl() {
  const deleted = [];
  const uploaded = [];
  let handle = 0;

  return {
    deleted,
    uploaded,
    gl: {
      createTexture: () => ++handle,
      bindTexture: () => undefined,
      texParameteri: () => undefined,
      deleteTexture: (texture) => deleted.push(texture),
      texImage2D: (...args) => uploaded.push([...args[8].subarray(args[9], args[9] + 4)]),
    },
  };
}

test('premultiplies straight uploads once and preserves premultiplied pixels and coverage', () => {
  const { gl, uploaded } = fakeGl();
  const textures = createTextures(gl);
  const straight = Uint8Array.of(200, 100, 50, 128);
  const premultiplied = Uint8Array.of(100, 50, 25, 128);
  const coverage = Uint8Array.of(200);

  textures.use(1, [0, 1, 1, 1, 0], 0, straight, false);
  textures.use(2, [0, 1, 1, 3, 0], 0, premultiplied, true);
  textures.use(3, [0, 1, 1, 2, 0], 0, coverage, false);
  straight.set([255, 64, 32, 0]);
  textures.use(1, [0, 1, 1, 1, 1], 0, straight, false);

  assert.deepEqual(uploaded, [[100, 50, 25, 128], [100, 50, 25, 128], [200], [0, 0, 0, 0]]);
  assert.deepEqual([...straight], [255, 64, 32, 0]);
  textures.destroy();
});
