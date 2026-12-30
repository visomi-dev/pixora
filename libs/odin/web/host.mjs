import { createEffects, linkProgram, setBlend } from './webgl-effects.mjs';
import { createInput } from './input.mjs';
import { createSurface } from './surface.mjs';
import { createControls } from './accessibility.mjs';
import { createTextures } from './textures.mjs';

/** Mounts a WebAssembly app and owns its canvas renderer, input listeners, and safe-area probe. */
export async function runWeb({ canvas, wasm, status, exports = {}, createAudio, onExit }) {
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
  const textures = createTextures(gl);
  const controlBounds = new Float32Array(4);
  const fetching = new Map();
  let invalidated = true;
  const backingObserver = new MutationObserver(() => {
    invalidated = true;
  });
  let audio;
  let input;
  const controls = createControls(canvas, abort.signal, (phase, id) => input?.queueControl(phase, id));
  let controlLeft;
  let controlTop;
  let controlScale;
  let controlVersion;
  let wheelUi;
  let layoutLeft;
  let layoutTop;
  let layoutScale;
  let cursor;
  let renderer;
  let floats;
  let words;
  let bytes;
  let inputWords;
  let wasHidden = false;
  let animationFrame;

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
      rgba: false,
      effects: undefined,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    };
  }

  const pixora = {
    audio_start(pointer, info) {
      if (!createAudio) {
        return 0;
      }

      audio ??= createAudio();
      refreshMemory();

      const offset = info / 4;
      const [count, channels, rate] = words.subarray(offset, offset + 3);
      const flags = words[offset + 5];
      const pcm = floats.subarray(pointer / 4, pointer / 4 + count);

      return audio.start(pcm, {
        channels,
        rate,
        speed: floats[offset + 3],
        level: floats[offset + 4],
        loop: Boolean(flags & 1),
        paused: Boolean(flags & 2),
      });
    },
    audio_change: (voice, gain, paused) => audio.change(voice, gain, Boolean(paused)),
    audio_status: (voice) => audio.status(voice),
    audio_stop: (voice) => audio.stop(voice),
    audio_close: () => audio?.destroy(),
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
    controls_begin(version, x, y, scale, ui) {
      wheelUi = ui;
      layoutLeft = surface.left + x;
      layoutTop = surface.top + y;
      layoutScale = scale;

      if (
        version === controlVersion &&
        layoutLeft === controlLeft &&
        layoutTop === controlTop &&
        scale === controlScale
      ) {
        return false;
      }

      controlVersion = version;
      controlLeft = layoutLeft;
      controlTop = layoutTop;
      controlScale = scale;
      controls.begin();

      return true;
    },
    control_put(id, name, length, bounds, flags) {
      refreshMemory();
      const i = bounds / 4;

      controlBounds[0] = layoutLeft + floats[i] * layoutScale;
      controlBounds[1] = layoutTop + floats[i + 1] * layoutScale;
      controlBounds[2] = floats[i + 2] * layoutScale;
      controlBounds[3] = floats[i + 3] * layoutScale;
      controls.put(id, memory.loadString(name, length), flags, controlBounds);
    },
    controls_end() {
      controls.end();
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
    fetch_begin(key, path, length) {
      const request = { controller: new AbortController(), size: -1 };

      fetching.set(key, request);
      fetch(memory.loadString(path, length), { signal: request.controller.signal })
        .then((response) => {
          if (!response.ok) {
            throw new Error('Asset read failed.');
          }

          return response.arrayBuffer();
        })
        .then((buffer) => {
          request.bytes = new Uint8Array(buffer);
          request.size = request.bytes.length <= 0x7fffffff ? request.bytes.length : -2;
        })
        .catch(() => {
          request.size = -2;
        });
    },
    fetch_size: (key) => fetching.get(key)?.size ?? -2,
    fetch_take(key, destination) {
      refreshMemory();
      bytes.set(fetching.get(key).bytes, destination);
    },
    fetch_cancel(key) {
      fetching.get(key)?.controller.abort();
      fetching.delete(key);
    },
    delete_texture: textures.release,
    use_texture(key, info, managed) {
      refreshMemory();

      const start = info / 4;

      const format = key === 0 ? 0 : words[start + 3];
      const rgba = format === 1 || format === 3;

      if (rgba !== renderer.rgba) {
        renderer.rgba = rgba;
        setBlend(gl, renderer, renderer.blend);
      }

      gl.uniform1i(renderer.mode, rgba ? 1 : format);

      return key !== 0 && textures.use(key, words, start, bytes, managed);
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
      refreshMemory();

      const offset = bounds / 4;

      return effects().prepareLayer(floats[offset], floats[offset + 1], floats[offset + 2], floats[offset + 3]);
    },
    apply_filter(operation, strength, coefficients) {
      refreshMemory();

      effects().applyFilter(operation, strength, coefficients ? floats : null, coefficients / 4);
    },
    apply_blur(steps) {
      refreshMemory();

      effects().applyBlur(floats, steps / 4);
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

  function previewWheel(x, y, delta, pages) {
    if (!wheelUi || document.hidden || canvas.hidden || gl.isContextLost()) {
      return false;
    }

    const api = memory.exports;

    return api.pixora_preview_wheel(wheelUi, x, y, delta, pages, api.default_context_ptr());
  }

  function connectInput() {
    input = createInput(canvas, { signal: abort.signal, surface, controls, previewWheel });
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
        textures.restore();
        renderer = createRenderer();
        invalidated = true;
      },
      listeners,
    );
  }

  function finish(...failure) {
    if (abort.signal.aborted) {
      return;
    }

    abort.abort();
    window.cancelAnimationFrame(animationFrame);
    backingObserver.disconnect();
    surface.destroy();
    const api = memory.exports;

    try {
      try {
        api?.[exports.destroy]?.(api.default_context_ptr());
      } finally {
        api?._end?.();
      }
    } catch (error) {
      if (failure.length === 0) {
        failure.push(error);
      }
    }

    audio?.destroy();
    for (const request of fetching.values()) {
      request.controller.abort();
    }
    fetching.clear();
    textures.destroy();
    renderer?.effects?.destroy();

    if (renderer) {
      gl.deleteVertexArray(renderer.vao);
      gl.deleteBuffer(renderer.vertices);
      gl.deleteBuffer(renderer.indices);
      gl.deleteProgram(renderer.program);
      renderer = undefined;
    }

    onExit?.(...failure);
  }

  function animate(api) {
    const context = api.default_context_ptr();
    let previous;

    function step(time) {
      const seconds = (time - (previous ?? time)) / 1000;

      previous = time;
      let running;

      try {
        running = api.step?.(seconds, context);
      } catch (error) {
        finish(error);

        return;
      }

      if (!running) {
        finish();

        return;
      }

      if (!abort.signal.aborted) {
        animationFrame = window.requestAnimationFrame(step);
      }
    }

    animationFrame = window.requestAnimationFrame(step);
  }

  try {
    backingObserver.observe(canvas, { attributeFilter: ['width', 'height'] });

    // Own the animation callback so stopping or trapping always releases the host.
    const imports = odin.setupDefaultImports(memory, null, memory.memory);
    const response = await fetch(wasm);
    const binary = await response.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(binary, { ...imports, pixora });
    const api = instance.exports;

    memory.setExports(api);

    if (api.memory) {
      memory.setMemory(api.memory);
    }

    api._start?.();
    connectInput();
    canvas.focus({ preventScroll: true });
    animate(api);

    return { destroy: () => finish(), requestMotionPermission: input.requestMotionPermission };
  } catch (error) {
    finish(error);

    throw error;
  }
}
