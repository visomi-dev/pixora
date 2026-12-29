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
    const rgba = words[start + 3] === 1;

    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      rgba ? gl.RGBA8 : gl.R8,
      words[start + 1],
      words[start + 2],
      0,
      rgba ? gl.RGBA : gl.RED,
      gl.UNSIGNED_BYTE,
      bytes,
      words[start],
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
