import { defineScene, GraphicsObject, onInit, signal } from 'pixora';

type Position = { x: number; y: number };
type Subscribe = (onPosition: (position: Position) => void) => () => void;

export function createPlayerScene(subscribe: Subscribe) {
  return defineScene((host) => {
    const x = signal(0);
    const y = signal(0);

    onInit(() => {
      host.add(GraphicsObject, {
        inputs: { x, y, draw: (g) => g.circle(0, 0, 7).fill(0x60a5fa) },
      });

      const unsubscribe = subscribe((position) => {
        x.value = position.x;
        y.value = position.y;
      });

      host.scope.onDestroy(unsubscribe);
    });
  });
}
