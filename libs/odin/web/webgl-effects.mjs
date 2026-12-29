function compileShader(gl, type, source) {
  const shader = gl.createShader(type);

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const error = gl.getShaderInfoLog(shader);

    gl.deleteShader(shader);

    throw new Error(error);
  }

  return shader;
}

/** Links shared GLSL sources and releases the intermediate shaders even if compilation or linking fails. */
export function linkProgram(gl, vertexSource, fragmentSource) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  let fragment = null;

  try {
    fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();

    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const error = gl.getProgramInfoLog(program);

      gl.deleteProgram(program);

      throw new Error(error);
    }

    return program;
  } finally {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
  }
}

export function setBlend(gl, renderer, mode) {
  renderer.blend = mode;
  gl.uniform1i(renderer.premultiply, Number(mode !== 1));

  switch (mode) {
    case 2:
      gl.blendFunc(gl.ONE, gl.ONE);
      break;
    case 3:
      gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      break;
    case 4:
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      break;
    default:
      gl.blendFuncSeparate(
        renderer.rgba ? gl.ONE : gl.SRC_ALPHA,
        gl.ONE_MINUS_SRC_ALPHA,
        gl.ONE,
        gl.ONE_MINUS_SRC_ALPHA,
      );
  }
}

function clamp(value, max) {
  return Math.max(0, Math.min(value, max));
}

export function createEffects(gl, renderer, { layerVertex, layerFragment }) {
  const surfaces = [];
  const clear = new Float32Array(4);
  let depth = 0;
  let maskDepth = 0;
  let stencilCleared = false;
  let layerProgram;
  let scratch;
  let regionActive = false;
  const region = new Int32Array(4);
  let input;
  let output;

  function createLayerProgram() {
    const program = linkProgram(gl, layerVertex, layerFragment);

    return {
      program,
      operation: gl.getUniformLocation(program, 'operation'),
      opacity: gl.getUniformLocation(program, 'opacity'),
      coefficients: gl.getUniformLocation(program, 'coefficients[0]'),
      stepSize: gl.getUniformLocation(program, 'stepSize'),
      blurBounds: gl.getUniformLocation(program, 'blurBounds'),
    };
  }

  function createSurface(stencil) {
    return {
      fbo: gl.createFramebuffer(),
      image: gl.createTexture(),
      stencil: stencil ? gl.createRenderbuffer() : null,
      width: 0,
      height: 0,
      parentMaskDepth: 0,
    };
  }

  function bindSurface(surface) {
    const w = renderer.width;
    const h = renderer.height;

    gl.bindFramebuffer(gl.FRAMEBUFFER, surface.fbo);
    gl.viewport(0, 0, w, h);

    if (surface.width === w && surface.height === h) {
      return;
    }

    surface.width = w;
    surface.height = h;
    gl.bindTexture(gl.TEXTURE_2D, surface.image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, surface.image, 0);

    if (!surface.stencil) {
      return;
    }

    gl.bindRenderbuffer(gl.RENDERBUFFER, surface.stencil);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, surface.stencil);
  }

  function maskTest() {
    if (maskDepth === 0) {
      gl.disable(gl.STENCIL_TEST);

      return;
    }

    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(maskDepth <= 255 ? gl.EQUAL : gl.NEVER, Math.min(maskDepth, 255), 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
  }

  function setRegion(left, top, w, h) {
    const { width, height, logicalWidth, logicalHeight } = renderer;

    region[0] = Math.floor(clamp((left * width) / logicalWidth, width));
    region[1] = height - Math.ceil(clamp(((top + h) * height) / logicalHeight, height));
    region[2] = Math.ceil(clamp(((left + w) * width) / logicalWidth, width));
    region[3] = height - Math.floor(clamp((top * height) / logicalHeight, height));
  }

  function layerScissor(x, y) {
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x + region[0], y + region[1], region[2] - region[0], region[3] - region[1]);
  }

  function filterPass(operation) {
    bindSurface(output);
    gl.clearBufferfv(gl.COLOR, 0, clear);
    layerScissor(0, 0);
    gl.bindTexture(gl.TEXTURE_2D, input.image);
    gl.uniform1i(layerProgram.operation, operation);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);

    const previous = input;

    input = output;
    output = previous;
  }

  return {
    destroy() {
      for (const surface of scratch ? [...surfaces, scratch] : surfaces) {
        gl.deleteFramebuffer(surface.fbo);
        gl.deleteTexture(surface.image);

        if (surface.stencil) {
          gl.deleteRenderbuffer(surface.stencil);
        }
      }

      if (layerProgram) {
        gl.deleteProgram(layerProgram.program);
      }
    },
    reset() {
      stencilCleared = false;
    },
    drawMask(first, count, push) {
      if (depth === 0 && !stencilCleared) {
        gl.clear(gl.STENCIL_BUFFER_BIT);
        stencilCleared = true;
      }

      const nextDepth = maskDepth + (push ? 1 : -1);

      if (Math.max(maskDepth, nextDepth) <= 255) {
        gl.enable(gl.STENCIL_TEST);
        gl.stencilFunc(gl.EQUAL, maskDepth, 255);
        gl.stencilOp(gl.KEEP, gl.KEEP, push ? gl.INCR : gl.DECR);
        gl.colorMask(false, false, false, false);
        gl.uniform1i(renderer.mode, 0);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
        gl.colorMask(true, true, true, true);
      }

      maskDepth = nextDepth;
      maskTest();
    },
    beginLayer() {
      const surface = (surfaces[depth] ??= createSurface(true));

      depth++;
      surface.parentMaskDepth = maskDepth;
      maskDepth = 0;
      maskTest();
      bindSurface(surface);
      // Texture-free geometry must also avoid an attachment still bound as a sampler.
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.clearBufferfv(gl.COLOR, 0, clear);
      gl.clear(gl.STENCIL_BUFFER_BIT);
    },
    prepareLayer(left, top, w, h) {
      regionActive = w > 0 && h > 0;

      if (!regionActive) {
        return false;
      }

      setRegion(left, top, w, h);
      layerProgram ??= createLayerProgram();
      scratch ??= createSurface(false);
      input = surfaces[depth - 1];
      output = scratch;
      gl.useProgram(layerProgram.program);
      gl.disable(gl.BLEND);

      return true;
    },
    applyFilter(operation, strength, coefficients, offset) {
      if (operation === 1) {
        gl.uniform1f(layerProgram.opacity, Math.max(0, Math.min(strength, 1)));
        filterPass(operation);
      } else if (operation === 2) {
        gl.uniform1fv(layerProgram.coefficients, coefficients, offset, 20);
        filterPass(operation);
      }
    },
    applyBlur(steps, offset) {
      gl.uniform4f(
        layerProgram.blurBounds,
        (region[0] + 0.5) / renderer.width,
        (region[1] + 0.5) / renderer.height,
        (region[2] - 0.5) / renderer.width,
        (region[3] - 0.5) / renderer.height,
      );

      for (let axis = 0; axis < 2; axis++) {
        for (let pass = 0; pass < 4; pass++) {
          const spacing = steps[offset + pass];

          gl.uniform2f(
            layerProgram.stepSize,
            axis === 0 ? spacing / renderer.logicalWidth : 0,
            axis === 1 ? spacing / renderer.logicalHeight : 0,
          );

          filterPass(3);
        }
      }
    },
    endLayer() {
      depth--;
      const x = depth === 0 ? renderer.x : 0;
      const y = depth === 0 ? renderer.y : 0;

      gl.bindFramebuffer(gl.FRAMEBUFFER, depth === 0 ? null : surfaces[depth - 1].fbo);
      gl.viewport(x, y, renderer.width, renderer.height);
      maskDepth = surfaces[depth].parentMaskDepth;
      maskTest();

      if (!regionActive) {
        return;
      }

      layerScissor(x, y);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1i(layerProgram.operation, 0);
      gl.bindTexture(gl.TEXTURE_2D, input.image);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
      gl.useProgram(renderer.program);
      setBlend(gl, renderer, renderer.blend);
    },
  };
}
