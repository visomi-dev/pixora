import { GraphicsObject, Scene, signal } from 'pixora';

export class Play extends Scene {
  readonly playerX = signal(48);

  override onInit(): void {
    this.add(GraphicsObject, {
      inputs: {
        x: this.playerX,
        y: 72,
        draw: (g) => g.circle(0, 0, 8).fill(0x60a5fa),
      },
    });
  }

  override onUpdate(dt: number): void {
    this.playerX.value = (this.playerX.value + dt * 0.04) % 240;
  }
}
