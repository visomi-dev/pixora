import { InjectionToken } from '../di/injector';

/**
 * Injects the same redraw function as `app.requestRender`. Call it after changing a PixiJS display
 * or texture directly outside an update or tween to request a draw on the next frame.
 * Multiple requests share one draw.
 * The function stays usable after scene destruction and has no effect after app destruction.
 *
 * @example
 * ```ts
 * import { ContainerObject, inject, RenderRequest } from 'pixora';
 *
 * class Selection extends ContainerObject {
 *   private readonly requestRender = inject(RenderRequest);
 *
 *   dim() {
 *     this.display.alpha = 0.5;
 *     this.requestRender();
 *   }
 * }
 * ```
 */
export const RenderRequest = new InjectionToken<() => void>('Pixora render request');

export function createRenderRequest() {
  const state = {
    pending: true,
    closing: false,
    request: () => {
      if (!state.closing) {
        state.pending = true;
      }
    },
  };

  return state;
}
