# API sketch

This example uses the app, scene, signal, input, and event APIs. A second example shows asset loading and signal animation.

The scene supplies starting position and speed inputs. The player owns its horizontal position and health and moves on the ticker while alive. The app applies bound display properties before rendering.

```ts
import {
  computed,
  createApp,
  createEventBus,
  defineObject,
  defineScene,
  DestroyRef,
  EventBus,
  GameObject,
  Graphics,
  inject,
  injectPointer,
  Input,
  input,
  onInit,
  onUpdate,
  Scene,
  signal,
} from 'pixora';

type Scenes = {
  play: { startX: number };
  pause: undefined;
};

type PlayEvents = { playerTapped: { x: number } };

class PlayerDisplay extends GameObject<Graphics> {
  constructor() {
    super(new Graphics().moveTo(0, -12).lineTo(10, 10).lineTo(-10, 10).closePath().fill(0x55bbff));
  }
}

class Player extends PlayerDisplay {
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

const PlayerFn = defineObject(PlayerDisplay, () => {
  const right = inject(Input).keyboard.isHeld('ArrowRight');
  const events = inject<EventBus<PlayEvents>>(EventBus);
  const pointer = injectPointer();
  const startX = input.required<number>();
  const speed = input.required<number>();
  const x = signal(0);
  const y = signal(100);
  const hp = signal(3);
  const visible = computed(() => hp.value > 0);

  pointer.onTap(() => events.emit('playerTapped', { x: x.value }));
  pointer.onDrag(({ phase, viewport }) => {
    if (phase === 'move') {
      x.value = viewport.x;
      y.value = viewport.y;
    }
  });

  onInit(() => {
    x.value = startX.value;
  });
  onUpdate((dt) => {
    if (visible.value && right.value) {
      x.value += (speed.value * dt) / 1000;
    }
  });

  return { startX, speed, x, y, hp, visible };
});

const PlayFn = defineScene<Scenes['play']>((host) => {
  const events = inject<EventBus<PlayEvents>>(EventBus);

  events.on('playerTapped', ({ x }) => console.log('Player tapped at', x));
  onInit(() => {
    host.add(PlayerFn, { inputs: { startX: host.payload.startX, speed: 180 } });
  });
});

const mount = document.createElement('div');
mount.style.height = '360px';
document.body.append(mount);

const app = await createApp<Scenes>({ mount, viewport: { mode: 'fit', width: 640, height: 360 } });
// Use Play here for the class version.
app.scenes.register('play', PlayFn, {
  providers: [{ provide: EventBus, useFactory: createEventBus<PlayEvents>, deps: [DestroyRef] }],
});
app.scenes.register(
  'pause',
  defineScene(() => undefined),
);
await app.scenes.goTo('play', { startX: 40 });
app.pixi.canvas.focus();

// A pause control can call these when opening and closing the overlay.
const pause = () => app.scenes.push('pause', undefined, { modal: true });
const resume = () => app.scenes.pop();
```

Scene classes read their typed payload through `this.payload`. A function scene reads `host.payload` during setup or in a registered callback. Use a class for custom display construction, JavaScript private fields, or protected extension. The player in both examples uses a class to construct the same custom display. Pass `{ providers: [...] }` when registering a scene that needs its own services. `scene.add` constructs children under the scene's injector. Declare dependencies, inputs, and named effect fields during construction. Read connected inputs in `onInit` or later. Effects declared in fields or setup start after `onInit`, and the owning scope disposes the effects and bindings on exit. See [ADR 0002](architecture/adr/0002-game-objects.md) and [ADR 0003](architecture/adr/0003-app-scenes-lifecycle.md).

The player moves while the canvas has focus and Arrow Right is held. A tap emits through the scene-provided bus. Pressing and releasing a key in the same frame still delivers both transitions to subscribers. The next update reads the released state. During pause, the overlay takes input and the player’s held state clears.

The drag handler uses `viewport` to move the player because its parent scene aligns with the logical viewport. Pointer samples also expose object-local `x` and `y`. Tap tolerance uses four logical viewport units even if the player moves or scales during the press.

## Assets and tweens

```ts
import {
  type AssetManifest,
  AssetRegistry,
  createApp,
  defineScene,
  inject,
  onEnter,
  onPrepare,
  Scene,
  signal,
  SpriteObject,
  tween,
} from 'pixora';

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

const PlayFn = defineScene((host) => {
  const assets = inject<AssetRegistry<typeof manifest>>(AssetRegistry);
  const shipX = signal(40);

  onPrepare(async (abort) => {
    await assets.loadBundle('play', abort);
    host.add(SpriteObject, { inputs: { texture: assets.get('ship'), x: shipX, y: 100 } });
  });

  onEnter(() => {
    tween(
      shipX,
      [
        { to: 180, durationMs: 400, easing: 'ease-out' },
        { to: 240, delayMs: 100, durationMs: 200 },
      ],
      host.scope,
    );
  });
});

const mount = document.createElement('div');
mount.style.height = '360px';
document.body.append(mount);
const app = await createApp<{ play: undefined }>({ mount, assets: manifest });
// Use Play here for the class version.
app.scenes.register('play', PlayFn);
await app.scenes.goTo('play');
```

An already active loading screen can read `assets.progress.value` and `assets.status.value` while the incoming scene prepares. The scene retains its textures until its displays are destroyed on exit. The tween advances before the scene's `onUpdate`, pauses if a modal blocks the scene, and cancels when the scene is disposed.

## Layout

Inject `Layout` to place existing children. For example, a scene can anchor a button inside the logical viewport.

```ts
import { Button, defineScene, inject, Layout, onInit, Scene } from 'pixora';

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

const PlayHudFn = defineScene((host) => {
  const layout = inject(Layout);

  onInit(() => {
    const root = layout.root(host, { snap: true });
    const pause = host.add(Button, {
      inputs: { label: 'Pause', onTap: () => console.log('Pause tapped') },
    });

    root.add(pause, { anchor: { x: 'end' }, offset: { x: -12, y: 12 } });
  });
});
```

Register an item's children through its handle and set `direction: 'row'` or `'column'` to stack them. Options can follow signals. `Panel` can supply padding and draw the allocated box, and `Label` wraps to a constrained width. `ScrollList` clips a column to its padded window and scrolls by drag, wheel, or keyboard. See the [layout guide](../apps/web/docs/guides/layout.md).
