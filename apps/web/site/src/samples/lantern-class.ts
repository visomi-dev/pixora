import { ContainerObject, GraphicsObject, input } from 'pixora';

import { drawLantern } from '../scenes/flight-art';

export class Lantern extends ContainerObject {
  readonly glow = input(0x91dafa);

  override onInit(): void {
    this.add(GraphicsObject, {
      inputs: {
        draw: (g) => drawLantern(g, this.glow.value),
      },
    });
  }
}
