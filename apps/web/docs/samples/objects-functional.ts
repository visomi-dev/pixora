import { defineObject, defineScene, GraphicsObject, input, onInit, signal } from 'pixora';

const Marker = defineObject((host) => {
  const radius = input.required<number>();

  onInit(() => {
    host.add(GraphicsObject, { inputs: { draw: (g) => g.circle(0, 40, radius.value).fill(0x60a5fa) } });
  });

  return { radius };
});

export const Play = defineScene((host) => {
  const playerX = signal(40);

  onInit(() => {
    host.add(Marker, { inputs: { x: playerX, radius: 6 } });
  });
});
