import { InjectionToken } from '../di/injector';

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
