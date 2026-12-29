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
