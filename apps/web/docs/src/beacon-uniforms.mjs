import '@pixi/3d';
import 'pixi.js/unsafe-eval';
import { uniformParsers } from 'pixi.js';

import { uniformParserFunctions, uniformSingleParserFunctions } from '#pixi-uniforms';
import { uboParserFunctions, uboSingleFunctionsSTD40 } from '#pixi-ubo';

function components(value) {
  if ('elements' in value) {
    return value.elements;
  }

  return 'x' in value ? [value.x, value.y, value.z] : [value.r, value.g, value.b];
}

// Pixi 3D adds matrix and vector parsers. The CSP adapter only has slots for PixiJS's own parsers.
const builtInCount = uniformParserFunctions.length;

for (const [position, { type }] of uniformParsers.slice(builtInCount).entries()) {
  const index = builtInCount + position;
  const upload = uniformSingleParserFunctions[type];
  const write = uboSingleFunctionsSTD40[type];

  uniformParserFunctions[index] = (...args) => {
    args[3] = components(args[3]);
    upload(...args);
  };
  uboParserFunctions[index] = (name, data, offset, uniforms, value) => {
    write(name, data, offset, uniforms, components(value));
  };
}
