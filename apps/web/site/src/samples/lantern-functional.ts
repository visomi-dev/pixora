import { defineObject, GraphicsObject, input, onInit } from 'pixora';

import { drawLantern } from '../scenes/flight-art';

export const Lantern = defineObject((host) => {
  const glow = input(0x91dafa);

  onInit(() => {
    host.add(GraphicsObject, {
      inputs: {
        draw: (g) => drawLantern(g, glow.value),
      },
    });
  });

  return { glow };
});
