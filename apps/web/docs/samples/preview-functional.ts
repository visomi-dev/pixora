import { defineScene, GraphicsObject, onInit, onUpdate, signal } from 'pixora';

export const Play = defineScene((host) => {
  const playerX = signal(48);

  onInit(() => {
    host.add(GraphicsObject, {
      inputs: {
        x: playerX,
        y: 72,
        draw: (g) => g.circle(0, 0, 8).fill(0x60a5fa),
      },
    });
  });

  onUpdate((dt: number) => {
    playerX.value = (playerX.value + dt * 0.04) % 240;
  });
});
