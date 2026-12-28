import { defineObject, inject, RenderRequest } from 'pixora';

export const Selection = defineObject((host) => {
  const requestRender = inject(RenderRequest);

  return {
    dim() {
      host.display.alpha = 0.5;
      requestRender();
    },
  };
});
