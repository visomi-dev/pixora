import { createEffects, linkProgram, setBlend } from './webgl-effects.mjs';
import { createInput } from './input.mjs';
import { createSurface } from './surface.mjs';

/** Mounts a WebAssembly app and owns its canvas renderer, input listeners, and safe-area probe. */
export async function runWeb({ canvas, wasm, status, actions, shareButtonKeys = false, exports = {} }) {
  const buttons = actions ? [...actions.querySelectorAll('button')] : [];
  // Keep the last frame available as a canvas source while the app is idle.
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    stencil: true,
    preserveDrawingBuffer: true,
  });

  if (!gl) {
    throw new Error('WebGL 2 is unavailable.');
  }

  const abort = new AbortController();
  const listeners = { signal: abort.signal };
  const memory = new odin.WasmMemoryInterface();
  const surface = createSurface(canvas, abort.signal);
  const shaders = {};
  let invalidated = true;
  const backingObserver = new MutationObserver(() => {
    invalidated = true;
  });
  let input;
  let cursor;
  let renderer;
  let floats;
  let words;
  let bytes;
  let overlayX;
  let overlayY;
  let overlayScale;
  let inputWords;
  let wasHidden = false;

  function createRenderer() {
    const program = linkProgram(gl, shaders.meshVertex, shaders.meshFragment);
    const vao = gl.createVertexArray();

    gl.bindVertexArray(vao);
    const vertices = gl.createBuffer();
    const indices = gl.createBuffer();

    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    for (const [location, size, offset] of [
      [0, 2, 0],
      [1, 2, 8],
      [2, 4, 16],
    ]) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 32, offset);
    }
    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program, 'image'), 0);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    return {
      program,
      vao,
      vertices,
      indices,
      projection: gl.getUniformLocation(program, 'projection'),
      mode: gl.getUniformLocation(program, 'mode'),
      premultiply: gl.getUniformLocation(program, 'premultiply'),
      blend: 1,
      textures: new Map(),
      effects: undefined,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    };
  }

  const pixora = {
    running: () => !abort.signal.aborted,
    initialize(pointer) {
      refreshMemory();
      const start = pointer / 4;

      for (const [index, [name, prefix]] of [
        ['meshVertex', ''],
        ['meshFragment', 'precision mediump float;\n'],
        ['layerVertex', ''],
        ['layerFragment', 'precision highp float;\n'],
      ].entries()) {
        const word = start + index * 2;

        shaders[name] = `#version 300 es\n${prefix}${memory.loadString(words[word], words[word + 1])}`;
      }

      renderer = createRenderer();
    },
    read_surface(pointer) {
      refreshMemory();
      surface.sample();
      const ratio = Math.min(window.devicePixelRatio || 1, 3);
      const w = Math.max(1, Math.round(surface.width * ratio));
      const h = Math.max(1, Math.round(surface.height * ratio));
      const start = pointer / 4;

      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        backingObserver.takeRecords();
        invalidated = true;
      }

      floats[start] = surface.width;
      floats[start + 1] = surface.height;
      floats[start + 2] = ratio;
      floats[start + 3] = surface.safeX;
      floats[start + 4] = surface.safeY;
      floats[start + 5] = surface.safeWidth;
      floats[start + 6] = surface.safeHeight;
      words[start + 7] = w;
      words[start + 8] = h;
      const hidden = !renderer || document.hidden || canvas.hidden || gl.isContextLost();

      if (hidden && !wasHidden) {
        input?.reset();
      }

      wasHidden = hidden;
      const result = Number(hidden) | (Number(invalidated) << 1);

      invalidated = false;

      return result;
    },
    sync_viewport(x, y, scale) {
      const left = surface.left + x;
      const top = surface.top + y;

      if (!actions || (left === overlayX && top === overlayY && scale === overlayScale)) {
        return;
      }

      actions.style.transform = `translate(${left}px, ${top}px) scale(${scale})`;
      overlayX = left;
      overlayY = top;
      overlayScale = scale;
    },
    begin_draw(pointer) {
      if (!renderer || gl.isContextLost()) {
        return false;
      }

      refreshMemory();
      const start = pointer / 4;
      const color = words[start + 6];

      renderer.x = words[start];
      renderer.width = words[start + 2];
      renderer.height = words[start + 3];
      renderer.y = words[start + 1];
      renderer.logicalWidth = floats[start + 4];
      renderer.logicalHeight = floats[start + 5];
      gl.uniform2f(renderer.projection, 2 / renderer.logicalWidth, -2 / renderer.logicalHeight);
      gl.clearColor(((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      renderer.effects?.reset();
      gl.viewport(renderer.x, renderer.y, renderer.width, renderer.height);

      return true;
    },
    next_input(pointer) {
      refreshMemory();

      return input?.consume(inputWords, pointer / 8) ?? false;
    },
    sync_motion(active, generation) {
      input?.syncMotion(active, generation);
    },
    input_time: () => performance.now(),
    pointer_cursor(show) {
      if (cursor === show) {
        return;
      }

      cursor = show;
      canvas.style.cursor = show ? 'pointer' : '';
    },
    prefers_touch: () => navigator.maxTouchPoints > 0,
    announce(text, length, visible) {
      if (!status) {
        return;
      }

      status.classList.toggle('visually-hidden', !visible);
      status.textContent = memory.loadString(text, length);
    },
    upload_mesh(vertices, vertexCount, indices, indexCount) {
      refreshMemory();
      uploadBuffer(gl.ARRAY_BUFFER, vertices, vertexCount * 8);
      uploadBuffer(gl.ELEMENT_ARRAY_BUFFER, indices, indexCount);
    },
    use_texture(key, info) {
      if (key === 0) {
        gl.uniform1i(renderer.mode, 0);

        return;
      }

      const start = info / 4;
      const mode = words[start + 3];
      const revision = words[start + 4];

      gl.uniform1i(renderer.mode, mode);
      let entry = renderer.textures.get(key);

      if (entry) {
        gl.bindTexture(gl.TEXTURE_2D, entry.handle);
      } else {
        entry = { handle: gl.createTexture(), revision: -1 };
        renderer.textures.set(key, entry);
        gl.bindTexture(gl.TEXTURE_2D, entry.handle);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }

      if (entry.revision === revision) {
        return;
      }

      const rgba = mode === 1;
      const pixels = words[start];
      const w = words[start + 1];
      const h = words[start + 2];

      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        rgba ? gl.RGBA8 : gl.R8,
        w,
        h,
        0,
        rgba ? gl.RGBA : gl.RED,
        gl.UNSIGNED_BYTE,
        bytes,
        pixels,
      );
      entry.revision = revision;
    },
    button_bounds(index, bounds) {
      const button = buttons[index];

      if (!button) {
        return;
      }

      if (bounds === 0) {
        if (document.activeElement === button) {
          canvas.focus({ preventScroll: true });
        }

        button.hidden = true;

        return;
      }

      refreshMemory();
      const start = bounds / 4;

      button.style.left = `${floats[start]}px`;
      button.style.top = `${floats[start + 1]}px`;
      button.style.width = `${floats[start + 2]}px`;
      button.style.height = `${floats[start + 3]}px`;
      button.hidden = false;
    },
    use_blend(mode) {
      setBlend(gl, renderer, mode);
    },
    draw_mask(first, count, push) {
      effects().drawMask(first, count, push);
    },
    begin_layer() {
      effects().beginLayer();
    },
    prepare_layer(bounds) {
      const offset = bounds / 4;

      return effects().prepareLayer(floats[offset], floats[offset + 1], floats[offset + 2], floats[offset + 3]);
    },
    apply_filter(operation, strength, coefficients) {
      effects().applyFilter(operation, strength, coefficients ? floats : null, coefficients / 4);
    },
    end_layer() {
      effects().endLayer();
    },
    submit(first, count) {
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
    },
  };

  function refreshMemory() {
    const buffer = memory.memory.buffer;

    if (words?.buffer === buffer) {
      return;
    }

    words = new Uint32Array(buffer);
    inputWords = new Float64Array(buffer);
    floats = new Float32Array(buffer);
    bytes = new Uint8Array(buffer);
  }

  function uploadBuffer(target, pointer, length) {
    if (length === 0) {
      gl.bufferData(target, 0, gl.DYNAMIC_DRAW);

      return;
    }

    gl.bufferData(target, words, gl.DYNAMIC_DRAW, pointer / 4, length);
  }

  function effects() {
    renderer.effects ??= createEffects(gl, renderer, shaders);

    return renderer.effects;
  }

  function connectInput() {
    const api = memory.exports;
    const context = api.default_context_ptr();

    input = createInput(canvas, buttons, { signal: abort.signal, shareButtonKeys, surface });
    for (const [index, button] of buttons.entries()) {
      button.addEventListener('click', () => api[exports.activate]?.(index, context), listeners);
    }
    document.addEventListener(
      'visibilitychange',
      () => {
        invalidated = true;

        if (document.hidden) {
          input.reset();
        }
      },
      listeners,
    );
    canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault();
        input.reset();
      },
      listeners,
    );
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        renderer = createRenderer();
        invalidated = true;
      },
      listeners,
    );
  }

  function destroy() {
    abort.abort();
    backingObserver.disconnect();
    surface.destroy();
    const api = memory.exports;

    api?.[exports.destroy]?.(api.default_context_ptr());
    renderer?.effects?.destroy();
    for (const { handle } of renderer?.textures.values() ?? []) {
      gl.deleteTexture(handle);
    }

    if (!renderer) {
      return;
    }

    gl.deleteVertexArray(renderer.vao);
    gl.deleteBuffer(renderer.vertices);
    gl.deleteBuffer(renderer.indices);
    gl.deleteProgram(renderer.program);
    renderer = undefined;
  }

  try {
    backingObserver.observe(canvas, { attributeFilter: ['width', 'height'] });

    await odin.runWasm(wasm, null, { pixora }, memory);

    connectInput();
    canvas.focus({ preventScroll: true });

    return { destroy, requestMotionPermission: input.requestMotionPermission };
  } catch (error) {
    destroy();

    throw error;
  }
}
