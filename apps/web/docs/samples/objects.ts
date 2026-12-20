import { Graphics } from 'pixi.js';

import { GameObject, input, Scene, signal } from 'pixora';

class Marker extends GameObject<Graphics> {
  readonly x = input(0);
  readonly radius = input.required<number>();

  constructor() {
    super(new Graphics());
  }

  override onInit(): void {
    this.display.circle(0, 40, this.radius.value).fill(0x60a5fa);
  }
}

export class Play extends Scene {
  readonly playerX = signal(40);

  override onInit(): void {
    this.add(Marker, { inputs: { x: this.playerX, radius: 6 } });
  }
}
