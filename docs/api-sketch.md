# API sketch

This example uses the current app, scene, signal, and game object APIs. Input and EventBus are planned for VIS-252. Tweens and layout are planned for VIS-253 and VIS-254 respectively.

The scene supplies starting position and speed inputs. The player owns its horizontal position and health and moves on the ticker while alive. The app applies bound display properties before rendering.

```ts
import { Graphics } from 'pixi.js';
import { computed, createApp, GameObject, input, Scene, signal } from 'pixora';

type Scenes = {
  play: { startX: number };
  pause: undefined;
};

class Player extends GameObject<Graphics> {
  readonly startX = input.required<number>();
  readonly speed = input.required<number>();
  readonly x = signal(0);
  readonly y = signal(100);
  readonly hp = signal(3);
  readonly visible = computed(() => this.hp.value > 0);

  constructor() {
    super(new Graphics().moveTo(0, -12).lineTo(10, 10).lineTo(-10, 10).closePath().fill(0x55bbff));
  }

  override onInit(): void {
    this.x.value = this.startX.value;
  }

  override onUpdate(dt: number): void {
    if (this.visible.value) {
      this.x.value += (this.speed.value * dt) / 1000;
    }
  }
}

class Play extends Scene<Scenes['play']> {
  override onInit(): void {
    this.add(Player, { inputs: { startX: this.payload.startX, speed: 180 } });
  }
}

const mount = document.createElement('div');
mount.style.height = '360px';
document.body.append(mount);

const app = await createApp<Scenes>({ mount, viewport: { mode: 'fit', width: 640, height: 360 } });
app.scenes.register('play', Play);
app.scenes.register('pause', Scene);
await app.scenes.goTo('play', { startX: 40 });
await app.scenes.push('pause', undefined, { modal: true });
await app.scenes.pop();
```

Scene classes read their typed payload through `this.payload`. Pass `{ providers: [...] }` when registering a scene that needs its own services. `scene.add` constructs children under the scene's injector. Declare dependencies, inputs, and named effect fields during construction. Read connected inputs in `onInit` or later. Effects declared in fields start after `onInit`, and the owning scope disposes the effects and bindings on exit. See [ADR 0002](adr/0002-game-objects.md) and [ADR 0003](adr/0003-app-scenes-lifecycle.md).
