import { createEffects, setBlend } from './harbor-effects.mjs';

(() => {
  const width = 420;
  const height = 740;
  const canvas = document.querySelector('canvas');
  const status = document.querySelector('#status');
  const actions = document.querySelector('#actions');
  const buttons = [...actions.querySelectorAll('button')];
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, stencil: true });

  if (!gl) {
    status.textContent = 'Lantern Harbor requires WebGL 2.';

    return;
  }

  const memory = new odin.WasmMemoryInterface();
  const keyCodes = new Map(
    ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space', 'Escape', 'KeyP', 'Enter', 'KeyI'].map((code, i) => [code, i]),
  );
  const pointerDevices = new Map([
    ['mouse', 1],
    ['touch', 2],
  ]);
  let renderer;
  let effectFloats;
  let cssScale = 1;
  let left = 0;
  let top = 0;

  function shader(type, source) {
    const result = gl.createShader(type);

    gl.shaderSource(result, source);
    gl.compileShader(result);

    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(result));
    }

    return result;
  }

  function createRenderer() {
    const vertex = shader(
      gl.VERTEX_SHADER,
      `#version 300 es
      layout(location = 0) in vec2 position;
      layout(location = 1) in vec2 uv;
      layout(location = 2) in vec4 color;
      out vec2 texCoord;
      out vec4 tint;
      void main() {
        gl_Position = vec4(position * vec2(2.0 / 420.0, -2.0 / 740.0) + vec2(-1.0, 1.0), 0.0, 1.0);
        texCoord = uv;
        tint = color;
      }`,
    );
    const fragment = shader(
      gl.FRAGMENT_SHADER,
      `#version 300 es
      precision mediump float;
      uniform sampler2D image;
      uniform int mode;
      uniform bool premultiply;
      in vec2 texCoord;
      in vec4 tint;
      out vec4 color;
      void main() {
        color = tint;
        if (mode == 1) {
          color *= texture(image, texCoord);
        } else if (mode == 2) {
          color.a *= texture(image, texCoord).r;
        }
        if (premultiply) color.rgb *= color.a;
      }`,
    );

    const program = gl.createProgram();

    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program));
    }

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
    gl.clearColor(7 / 255, 15 / 255, 28 / 255, 1);

    return {
      program,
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

  function fit() {
    const bounds = canvas.getBoundingClientRect();

    cssScale = Math.min(bounds.width / width, bounds.height / height);
    left = bounds.left + (bounds.width - width * cssScale) / 2;
    top = bounds.top + (bounds.height - height * cssScale) / 2;

    return bounds;
  }

  const harbor = {
    begin_frame() {
      if (document.hidden || gl.isContextLost()) {
        return 0;
      }

      const bounds = fit();

      actions.style.transform = `translate(${left}px, ${top}px) scale(${cssScale})`;
      const ratio = Math.min(window.devicePixelRatio || 1, 3);
      const w = Math.max(1, Math.round(bounds.width * ratio));
      const h = Math.max(1, Math.round(bounds.height * ratio));

      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      gl.clear(gl.COLOR_BUFFER_BIT);
      const scale = cssScale * ratio;
      const viewportWidth = Math.round(width * scale);
      const viewportHeight = Math.round(height * scale);

      renderer.x = Math.floor((w - viewportWidth) / 2);
      renderer.y = Math.floor((h - viewportHeight) / 2);
      renderer.width = viewportWidth;
      renderer.height = viewportHeight;
      renderer.effects?.reset();
      gl.viewport(renderer.x, renderer.y, viewportWidth, viewportHeight);

      return scale;
    },
    css_scale: () => cssScale,
    prefers_touch: () => navigator.maxTouchPoints > 0,
    announce(text, length) {
      status.classList.add('visually-hidden');
      status.textContent = memory.loadString(text, length);
    },
    upload_mesh(vertices, vertexCount, indices, indexCount) {
      const buffer = memory.memory.buffer;

      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(buffer, vertices, vertexCount * 8), gl.DYNAMIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(buffer, indices, indexCount), gl.DYNAMIC_DRAW);
    },
    use_texture(key, info) {
      if (key === 0) {
        gl.uniform1i(renderer.mode, 0);

        return;
      }

      const [pixels, w, h, mode, revision] = memory.loadU32Array(info, 5);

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
      const data = new Uint8Array(memory.memory.buffer, pixels, w * h * (rgba ? 4 : 1));

      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        rgba ? gl.RGBA8 : gl.R8,
        w,
        h,
        0,
        rgba ? gl.RGBA : gl.RED,
        gl.UNSIGNED_BYTE,
        data,
      );
      entry.revision = revision;
    },
    action_bounds(action, bounds) {
      const button = buttons[action - 1];

      if (bounds === 0) {
        if (document.activeElement === button) {
          canvas.focus({ preventScroll: true });
        }

        button.hidden = true;

        return;
      }

      const [x, y, w, h] = memory.loadF32Array(bounds, 4);

      button.style.left = `${x}px`;
      button.style.top = `${y}px`;
      button.style.width = `${w}px`;
      button.style.height = `${h}px`;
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
      const values = effectMemory();
      const offset = bounds / 4;

      return effects().prepareLayer(values[offset], values[offset + 1], values[offset + 2], values[offset + 3]);
    },
    apply_filter(operation, strength, coefficients) {
      effects().applyFilter(operation, strength, coefficients ? effectMemory() : null, coefficients / 4);
    },
    end_layer() {
      effects().endLayer();
    },
    submit(first, count) {
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
    },
  };

  function effectMemory() {
    if (effectFloats?.buffer !== memory.memory.buffer) {
      effectFloats = new Float32Array(memory.memory.buffer);
    }

    return effectFloats;
  }

  function effects() {
    renderer.effects ??= createEffects(gl, renderer, shader, width, height);

    return renderer.effects;
  }

  function connectInput() {
    const api = memory.exports;
    const context = api.default_context_ptr();
    const captured = new Set();

    for (const [index, button] of buttons.entries()) {
      button.addEventListener('click', () => api.harbor_activate(index + 1, context));
    }
    for (const [phase, type] of [
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'pointerleave',
      'lostpointercapture',
    ].entries()) {
      canvas.addEventListener(type, (event) => {
        if (phase === 0) {
          if (event.button !== 0) {
            return;
          }

          canvas.focus({ preventScroll: true });
          canvas.setPointerCapture(event.pointerId);
          captured.add(event.pointerId);
        } else if (phase === 2 || phase === 3) {
          captured.delete(event.pointerId);
        } else if (phase === 5 && !captured.delete(event.pointerId)) {
          return;
        }

        fit();
        const hover = api.harbor_pointer(
          phase === 5 ? 3 : phase,
          event.pointerId,
          (event.clientX - left) / cssScale,
          (event.clientY - top) / cssScale,
          pointerDevices.get(event.pointerType) ?? 0,
          context,
        );

        canvas.style.cursor = hover ? 'pointer' : '';
      });
    }
    for (const type of ['keydown', 'keyup']) {
      window.addEventListener(type, (event) => {
        const key = keyCodes.get(event.code);

        if (key === undefined || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) {
          return;
        }

        if (buttons.includes(event.target) && (event.code === 'Enter' || event.code === 'Space')) {
          if (type === 'keyup') {
            api.harbor_key(key, false, false, context);
          } else if (event.repeat) {
            event.preventDefault();
          }

          return;
        }

        event.preventDefault();
        api.harbor_key(key, type === 'keydown', event.repeat, context);
      });
    }
    const pause = () => {
      api.harbor_blur(context);
      canvas.style.cursor = '';
    };

    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        pause();
      }
    });
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      pause();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      renderer = createRenderer();
    });

    if (document.hidden) {
      pause();
    }
  }

  async function start() {
    renderer = createRenderer();

    await odin.runWasm('./lantern-harbor.wasm', null, { harbor }, memory);

    connectInput();
    canvas.focus({ preventScroll: true });
  }

  start().catch((error) => {
    console.error(error);
    status.textContent = 'Lantern Harbor could not start. Reload to try again.';
  });
})();
