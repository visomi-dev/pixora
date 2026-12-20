# API sketch

This sketch shows game objects in the example shooter. The app, scene, input, and event APIs in the example are proposed.

The scene passes a signal for `x` and a plain value for the required `speed` input. The ship owns its vertical position and health. The app applies `x`, `y`, and `visible` to the ship's display object in the frame's binding flush.

```ts
import { Graphics } from 'pixi.js';
import { computed, createApp, effect, EventBus, GameObject, inject, input, Input, Scene, signal } from 'pixora';

type PlayEvents = {
  'ship-lost': undefined;
};

class Player extends GameObject<Graphics> {
  private readonly controls = inject(Input);
  private readonly events = inject<EventBus<PlayEvents>>(EventBus);

  readonly x = input(0);
  readonly speed = input.required<number>();
  readonly y = signal(100);
  readonly hp = signal(3);
  readonly alive = computed(() => this.hp.value > 0);
  readonly visible = computed(() => this.alive.value);

  constructor() {
    super(new Graphics().moveTo(0, -12).lineTo(10, 10).lineTo(-10, 10).closePath().fill(0x55bbff));
  }

  override onUpdate(dt: number): void {
    if (this.alive.value && this.controls.keyboard.isHeld('ArrowUp').value) {
      this.y.value -= (this.speed.value * dt) / 1000;
    }
  }

  takeHit(): void {
    this.hp.value = Math.max(0, this.hp.value - 1);
  }

  readonly publishLossEffect = effect(() => {
    if (!this.alive.value) {
      this.events.emit('ship-lost', undefined);
    }
  });
}

const playerX = signal(40);

class Play extends Scene {
  override onInit(): void {
    this.add(Player, { inputs: { x: playerX, speed: 180 } });
  }
}

const app = await createApp<{ play: undefined }>({ mount: document.body });
app.scenes.register('play', () => new Play());
await app.scenes.goTo('play');
playerX.value = 64;
```

`scene.add` constructs the ship in the scene's [injection context](adr/0007-dependency-injection.md). Declare dependencies, inputs, and effect fields during construction. The ship reads its connected inputs in `onInit` and later. Its effects start after `onInit` completes. On scene exit, the ship's scope disposes the effect and bindings. A game object can register other cleanup with `this.scope.onDestroy(cleanup)`. See [ADR 0002](adr/0002-game-objects.md) for the lifecycle.
