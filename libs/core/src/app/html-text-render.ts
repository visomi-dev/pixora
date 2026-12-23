import type { Renderer } from 'pixi.js';

import type { Scope } from '../reactive/scope';

export function requestRenderOnHtmlTextReady(renderer: Renderer, scope: Scope, requestRender: () => void): void {
  const htmlText = renderer.htmlText;

  if (typeof htmlText?.getTexturePromise !== 'function') {
    return;
  }

  const original = htmlText.getTexturePromise;
  const descriptor = Object.getOwnPropertyDescriptor(htmlText, 'getTexturePromise');

  htmlText.getTexturePromise = function (options) {
    const texture = original.call(this, options);

    // PixiJS 8.24's HTMLTextPipe assigns the texture in a promise continuation.
    // requestRender only marks the next tick, after the pipe's continuation has run.
    void texture.then(requestRender, () => {
      // The pipe handles the rejection on its own branch.
    });

    return texture;
  };

  scope.onDestroy(() => {
    if (descriptor) {
      Object.defineProperty(htmlText, 'getTexturePromise', descriptor);
    } else {
      Reflect.deleteProperty(htmlText, 'getTexturePromise');
    }
  });
}
