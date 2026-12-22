import { createApp, defineScene, GraphicsObject, onInit, onUpdate, signal } from 'pixora';

const Play = defineScene((host) => {
  const xPosition = signal(32);

  onInit(() => {
    host.add(GraphicsObject, {
      inputs: {
        x: xPosition,
        y: 90,
        draw: (g) => g.circle(0, 0, 8).fill(0x60a5fa),
      },
    });
  });

  onUpdate((dt: number) => {
    xPosition.value = (xPosition.value + dt * 0.06) % 320;
  });
});

const mount = document.createElement('div');

mount.style.width = 'min(100%, 640px)';
mount.style.height = '360px';
document.body.append(mount);

const app = await createApp<{ play: undefined }>({
  mount,
  viewport: { mode: 'fit', width: 320, height: 180 },
  renderer: { preference: 'webgl', background: 0x18181b },
});

app.scenes.register('play', Play);

await app.scenes.goTo('play');

window.addEventListener('pagehide', () => app.destroy(), { once: true });
