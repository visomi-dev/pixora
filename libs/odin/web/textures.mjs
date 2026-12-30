/** Owns GL textures for one app, keeping unload registrations across context restoration. */
export function createTextures(gl) {
  const entries = new Map();
  const watched = new Set();

  function createEntry(key) {
    const entry = { handle: gl.createTexture(), revision: -1 };

    entries.set(key, entry);
    gl.bindTexture(gl.TEXTURE_2D, entry.handle);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    return entry;
  }

  function upload(entry, words, start, bytes) {
    const offset = words[start];
    const width = words[start + 1];
    const height = words[start + 2];
    const format = words[start + 3];
    const rgba = format !== 2;
    const pixels = format === 1 ? premultiply(bytes.subarray(offset, offset + width * height * 4)) : bytes;

    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      rgba ? gl.RGBA8 : gl.R8,
      width,
      height,
      0,
      rgba ? gl.RGBA : gl.RED,
      gl.UNSIGNED_BYTE,
      pixels,
      format === 1 ? 0 : offset,
    );

    entry.revision = words[start + 4];
  }

  return {
    use(key, words, start, bytes, managed) {
      let entry = entries.get(key);

      if (entry) {
        gl.bindTexture(gl.TEXTURE_2D, entry.handle);
      } else {
        entry = createEntry(key);
      }

      if (entry.revision !== words[start + 4]) {
        upload(entry, words, start, bytes);
      }

      if (!managed || watched.has(key)) {
        return false;
      }

      watched.add(key);

      return true;
    },
    release(key) {
      watched.delete(key);
      const entry = entries.get(key);

      if (!entry) {
        return;
      }

      gl.deleteTexture(entry.handle);
      entries.delete(key);
    },
    restore() {
      entries.clear();
    },
    destroy() {
      for (const { handle } of entries.values()) {
        gl.deleteTexture(handle);
      }
      entries.clear();
      watched.clear();
    },
  };
}

// Convert caller-owned straight pixels at upload, without mutating their WASM storage.
function premultiply(source) {
  const pixels = new Uint8Array(source);

  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;

    pixels[i] = Math.round(pixels[i] * alpha);
    pixels[i + 1] = Math.round(pixels[i + 1] * alpha);
    pixels[i + 2] = Math.round(pixels[i + 2] * alpha);
  }

  return pixels;
}
