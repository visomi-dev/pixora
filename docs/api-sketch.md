# API sketch

**Design sketch only. This API is proposed and is not implemented.**

The play scene binds a square's position to a signal. Pressing Right updates the signal. Pressing Escape enters the menu and disposes the play scene, including its two keyboard listeners and the square's binding.

```ts
import { Graphics } from 'pixi.js';
import { createApp, GameObject, Scene, signal } from 'pixora';

type ScenePayloads = {
  menu: undefined;
  play: { startX: number };
};

const app = await createApp<ScenePayloads>({ mount: document.body });

app.scenes.register('menu', () => new Scene());
app.scenes.register('play', ({ startX }) => {
  const scene = new Scene();
  const x = signal(startX);
  const player = new GameObject(new Graphics().rect(0, 0, 24, 24).fill(0x55bbff));

  player.bind('x', x);
  player.bind('y', 100);
  scene.add(player);

  scene.scope.own(
    app.input.keyboard.onDown('ArrowRight', () => {
      x.value += 12;
    }),
  );
  scene.scope.own(
    app.input.keyboard.onDown('Escape', () => {
      void app.scenes.goTo('menu');
    }),
  );

  return scene;
});

await app.scenes.goTo('play', { startX: 40 });
```
