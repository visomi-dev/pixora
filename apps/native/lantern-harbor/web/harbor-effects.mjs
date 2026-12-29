const layerVertex = `#version 300 es
out vec2 texCoord;
void main() {
	vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
	gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
	texCoord = corner;
}`;

const layerFragment = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform int operation;
uniform float opacity;
uniform float coefficients[20];
uniform vec2 stepSize;
in vec2 texCoord;
out vec4 color;

vec4 sampleLayer(vec2 uv) {
	if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
	return texture(image, uv);
}

vec4 transformColor(vec4 p) {
	vec4 straight = vec4(p.a > 0.0 ? p.rgb / p.a : vec3(0.0), p.a);
	vec4 result;
	for (int row = 0; row < 4; ++row) {
		int i = row * 5;
		vec4 weights = vec4(coefficients[i], coefficients[i + 1], coefficients[i + 2], coefficients[i + 3]);
		result[row] = dot(straight, weights) + coefficients[i + 4];
	}
	return vec4(result.rgb * result.a, result.a);
}

void main() {
	vec4 p = sampleLayer(texCoord);
	if (operation == 1) {
		color = p * opacity;
	} else if (operation == 2) {
		color = transformColor(p);
	} else if (operation == 3) {
		color = p * 0.250301
			+ (sampleLayer(texCoord - stepSize) + sampleLayer(texCoord + stepSize)) * 0.221461
			+ (sampleLayer(texCoord - stepSize * 2.0) + sampleLayer(texCoord + stepSize * 2.0)) * 0.153388;
	} else {
		color = p;
	}
}`;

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
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
}

function clamp(value, max) {
  return Math.max(0, Math.min(value, max));
}

export function createEffects(gl, renderer, shader, width, height) {
  const surfaces = [];
  const clear = new Float32Array(4);
  let depth = 0;
  let maskDepth = 0;
  let stencilCleared = false;
  let layerProgram;
  let scratch;
  let regionActive = false;
  const region = new Float32Array(4);
  let input;
  let output;

  function createLayerProgram() {
    const vertex = shader(gl.VERTEX_SHADER, layerVertex);
    const fragment = shader(gl.FRAGMENT_SHADER, layerFragment);
    const program = gl.createProgram();

    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const error = gl.getProgramInfoLog(program);

      gl.deleteProgram(program);

      throw new Error(error);
    }

    return {
      program,
      operation: gl.getUniformLocation(program, 'operation'),
      opacity: gl.getUniformLocation(program, 'opacity'),
      coefficients: gl.getUniformLocation(program, 'coefficients[0]'),
      stepSize: gl.getUniformLocation(program, 'stepSize'),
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

  function layerScissor(x, y) {
    const left = region[0];
    const top = region[1];
    const w = region[2];
    const h = region[3];

    const x0 = Math.floor(clamp((left * renderer.width) / width, renderer.width));
    const y0 = Math.floor(clamp((top * renderer.height) / height, renderer.height));
    const x1 = Math.ceil(clamp(((left + w) * renderer.width) / width, renderer.width));
    const y1 = Math.ceil(clamp(((top + h) * renderer.height) / height, renderer.height));

    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x + x0, y + renderer.height - y1, x1 - x0, y1 - y0);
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

      region[0] = left;
      region[1] = top;
      region[2] = w;
      region[3] = h;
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
      } else if (strength > 0 && Number.isFinite(strength)) {
        gl.uniform2f(layerProgram.stepSize, strength / width, 0);
        filterPass(operation);
        gl.uniform2f(layerProgram.stepSize, 0, strength / height);
        filterPass(operation);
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
