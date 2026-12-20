# API sketch

This example uses the app, scene, signal, input, and event APIs. A second example shows asset loading and signal animation.

The scene supplies starting position and speed inputs. The player owns its horizontal position and health and moves on the ticker while alive. The app applies bound display properties before rendering.

```ts
import { Graphics } from 'pixi.js';
import {
  computed,
  createApp,
  createEventBus,
  DestroyRef,
  EventBus,
  GameObject,
  inject,
  injectPointer,
  Input,
  input,
  Scene,
  signal,
} from 'pixora';

type Scenes = {
  play: { startX: number };
  pause: undefined;
};

type PlayEvents = { playerTapped: { x: number } };

class Player extends GameObject<Graphics> {
  readonly keyboard = inject(Input).keyboard;
  readonly right = this.keyboard.isHeld('ArrowRight');
  readonly events = inject<EventBus<PlayEvents>>(EventBus);
  readonly pointer = injectPointer();
  readonly tap = this.pointer.onTap(() => this.events.emit('playerTapped', { x: this.x.value }));
  readonly drag = this.pointer.onDrag(({ phase, viewport }) => {
    if (phase === 'move') {
      this.x.value = viewport.x;
      this.y.value = viewport.y;
    }
  });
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
    if (this.visible.value && this.right.value) {
      this.x.value += (this.speed.value * dt) / 1000;
    }
  }
}

class Play extends Scene<Scenes['play']> {
  readonly events = inject<EventBus<PlayEvents>>(EventBus);
  readonly playerTapped = this.events.on('playerTapped', ({ x }) => console.log('Player tapped at', x));

  override onInit(): void {
    this.add(Player, { inputs: { startX: this.payload.startX, speed: 180 } });
  }
}

const mount = document.createElement('div');
mount.style.height = '360px';
document.body.append(mount);

const app = await createApp<Scenes>({ mount, viewport: { mode: 'fit', width: 640, height: 360 } });
app.scenes.register('play', Play, {
  providers: [{ provide: EventBus, useFactory: createEventBus<PlayEvents>, deps: [DestroyRef] }],
});
app.scenes.register('pause', Scene);
await app.scenes.goTo('play', { startX: 40 });
app.pixi.canvas.focus();

// A pause control can call these when opening and closing the overlay.
const pause = () => app.scenes.push('pause', undefined, { modal: true });
const resume = () => app.scenes.pop();
```

Scene classes read their typed payload through `this.payload`. Pass `{ providers: [...] }` when registering a scene that needs its own services. `scene.add` constructs children under the scene's injector. Declare dependencies, inputs, and named effect fields during construction. Read connected inputs in `onInit` or later. Effects declared in fields start after `onInit`, and the owning scope disposes the effects and bindings on exit. See [ADR 0002](architecture/adr/0002-game-objects.md) and [ADR 0003](architecture/adr/0003-app-scenes-lifecycle.md).

The player moves while the canvas has focus and Arrow Right is held. A tap emits through the scene-provided bus. Pressing and releasing a key in the same frame still delivers both transitions to subscribers. The next update reads the released state. During pause, the overlay takes input and the player’s held state clears.

The drag handler uses `viewport` to move the player because its parent scene aligns with the logical viewport. Pointer samples also expose object-local `x` and `y`. Tap tolerance uses four logical viewport units even if the player moves or scales during the press.

## Assets and tweens

```ts
import { AssetRegistry, createApp, inject, Scene, signal, SpriteObject, tween, type AssetManifest } from 'pixora';

const manifest = {
  textures: { ship: '/art/ship.png' },
  spritesheets: { effects: '/art/effects.json' },
  bundles: { play: ['ship', 'effects'] },
} as const satisfies AssetManifest;

class Play extends Scene {
  readonly assets = inject<AssetRegistry<typeof manifest>>(AssetRegistry);
  readonly shipX = signal(40);

  override async onPrepare(signal: AbortSignal): Promise<void> {
    await this.assets.loadBundle('play', signal);
    this.add(SpriteObject, { inputs: { texture: this.assets.get('ship'), x: this.shipX, y: 100 } });
  }

  override onEnter(): void {
    tween(
      this.shipX,
      [
        { to: 180, durationMs: 400, easing: 'ease-out' },
        { to: 240, delayMs: 100, durationMs: 200 },
      ],
      this.scope,
    );
  }
}

const mount = document.createElement('div');
mount.style.height = '360px';
document.body.append(mount);
const app = await createApp<{ play: undefined }>({ mount, assets: manifest });
app.scenes.register('play', Play);
await app.scenes.goTo('play');
```

An already active loading screen can read `assets.progress.value` and `assets.status.value` while the incoming scene prepares. The scene retains its textures until its displays are destroyed on exit. The tween advances before the scene's `onUpdate`, pauses if a modal blocks the scene, and cancels when the scene is disposed.

## Layout

Inject `Layout` to place existing children. For example, a scene can anchor a button inside the logical viewport.

```ts
import { Button, inject, Layout, Scene } from 'pixora';

class PlayHud extends Scene {
  private readonly layout = inject(Layout);

  override onInit(): void {
    const root = this.layout.root(this, { snap: true });
    const pause = this.add(Button, {
      inputs: { label: 'Pause', onTap: () => console.log('Pause tapped') },
    });

    root.add(pause, { anchor: { x: 'end' }, offset: { x: -12, y: 12 } });
  }
}
```

Register an item's children through its handle and set `direction: 'row'` or `'column'` to stack them. Options can follow signals. `Panel` can supply padding and draw the allocated box, and `Label` wraps to a constrained width. See the [layout guide](../apps/web/docs/guides/layout.md).
