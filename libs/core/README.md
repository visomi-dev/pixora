<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/visomi-dev/pixora/main/assets/brand/logotype-dark.svg" />
    <img src="https://raw.githubusercontent.com/visomi-dev/pixora/main/assets/brand/logotype.svg" alt="Pixora" width="240" />
  </picture>
</h1>

Pixora is a TypeScript library for building web games with PixiJS 8.24.0 or a compatible later v8 release. The API is built around signals and game objects.

Pixora 1.0 is in beta. No breaking API changes are planned before 1.0. The `pixora/3d` and `pixora/sound` entries are experimental and can still change.

The `next` tag installs the latest beta.

```sh
npm install pixora@next pixi.js@^8.24.0
```

See the [Installation guide](https://pixora.visomi.dev/docs/guides/installation/).

## Import PixiJS and Pixora together

```ts
import { Container, Rectangle, type Graphics, defineObject, GraphicsObject, signal } from 'pixora';
```

`Container`, `Rectangle`, and the `Graphics` type come from PixiJS. `defineObject`, `GraphicsObject`, and `signal` are part of Pixora's API. Pixora re-exports the PixiJS package entry unchanged. [PixiJS API reference](https://pixijs.download/v8.24.0/docs/)

Install `pixi.js@^8.24.0` alongside Pixora to satisfy its peer dependency. Import subpaths such as `pixi.js/unsafe-eval` directly from PixiJS.

## Lint your game

Use the recommended flat config from `pixora/eslint` to check your project's layout, file names, imports, and update hooks. See the [ESLint guide](https://pixora.visomi.dev/docs/guides/eslint/).

## Work with a coding agent

Copy the bundled Pixora skill into your project's skills directory to give Claude Code or Codex examples and guidance for the version you installed. See the [Agent skill guide](https://pixora.visomi.dev/docs/guides/agent-skill/).

## Reactive core

Read and update signals through `.value`. Computed signals derive read-only values, and `batch` groups updates so effects observe them together.

```ts
import { computed, effect, Scope, signal } from 'pixora';

const scope = new Scope();
const score = signal(0);
const label = computed(() => `Score ${score.value}`);

scope.run(() => {
  effect(() => console.log(label.value));
});

score.value += 10;
scope.dispose();
```

Effects created in `scope.run()` start immediately. Effects declared in game object fields or setup start after initialization. The owning scope disposes both. An effect may return a cleanup for its current run. Use `scope.createChild()` for a nested lifetime and `scope.onDestroy()` for other resources.

## App and scenes

Size the mount in CSS or JavaScript. `createApp` mounts a PixiJS canvas and starts the ticker. Register scenes by key using a payload map, then navigate with `goTo`.

```ts
import { createApp, defineScene, GraphicsObject, onInit, Scene } from 'pixora';

type Scenes = { play: { startX: number }; pause: undefined };

class Play extends Scene<Scenes['play']> {
  override onInit(): void {
    this.add(GraphicsObject, {
      inputs: {
        x: this.payload.startX,
        y: 90,
        draw: (graphics) => graphics.circle(0, 0, 12).fill(0x55bbff),
      },
    });
  }
}

const PlayFn = defineScene<Scenes['play']>((host) => {
  onInit(() => {
    host.add(GraphicsObject, {
      inputs: {
        x: host.payload.startX,
        y: 90,
        draw: (graphics) => graphics.circle(0, 0, 12).fill(0x55bbff),
      },
    });
  });
});

const mount = document.createElement('div');
mount.style.width = 'min(100%, 640px)';
mount.style.height = '360px';
document.body.append(mount);

const app = await createApp<Scenes>({
  mount,
  viewport: { mode: 'fit', width: 320, height: 180 },
  renderer: { background: 0x142133, antialias: true },
});

// Use Play here for the class version.
app.scenes.register('play', PlayFn);
app.scenes.register(
  'pause',
  defineScene(() => undefined),
);
await app.scenes.goTo('play', { startX: 80 });
await app.scenes.push('pause', undefined, { modal: true });
await app.scenes.pop();

// Call app.destroy() when the game is unmounted.
```

Fit mode centers a fixed logical size and clips the scene to its bounds. The default resize mode tracks the mount's content area. Read `app.viewport.size.value`, `scale.value`, and `orientation.value` for viewport state. Read `app.viewport.safeArea.value` for the logical rectangle inside the browser's safe-area insets. The app tries WebGPU, then WebGL with WebGL2 preferred. Set `renderer.preference` to select a backend.

The ticker runs continuously. The default `render: 'on-demand'` draws the first frame and redraws when Pixora applies visual changes or runs active `onUpdate` hooks or tweens. Prefer signal-bound inputs for display changes. After direct PixiJS mutations from timers, promises, or DOM or PixiJS event handlers, call `app.requestRender()` to schedule one draw on the next frame. Scenes, game objects, and services can capture the same function with `inject(RenderRequest)`. Use `render: 'always'` to draw every visible tick, such as when shared-ticker sprites, 3D model clips, video, or canvas textures update independently.

Scene transitions run at frame boundaries. An optional `onPrepare(signal)` hook can load data before entry. A modal overlay pauses updates below it and keeps the underlying scenes visible. Use `onEnter`, `onExit`, `onPause`, and `onResume` for scene lifecycle work. Read `app.scenes.stack.value` for the keys in drawing order.

Pass `providers` to `createApp` for shared services or to `register` for services created per entry. Inject `Viewport`, `AppTicker`, and `SceneManager` from scenes and objects. The underlying PixiJS application is available through `app.pixi`.

## Game objects

Extend `GameObject<Display>` to own a PixiJS display object. `ContainerObject`, `SpriteObject`, `TextObject`, and `GraphicsObject` use an `Object` suffix so they can be imported alongside their corresponding PixiJS classes.

For a raw PixiJS `Text` inside a custom display, the game sets its own `resolution` to account for fit scaling.

Use `defineObject(setup)` for a container or `defineObject(Base, setup)` with a concrete zero-argument base. Setup runs synchronously once with the actual object as `host`. Return public members as a record and use closures for local state. Declare inputs with `input(defaultValue)` or `input.required<T>()` and return each under one key. A class declares inputs as public readonly fields. Pass constants or Preact signals in `add(Type, { inputs })`. Read input values in `onInit` or later. A plain object with a `.value` property is a constant.

Use a class for a custom display constructor, JavaScript private fields, protected extension, or inheritance. The two styles can add children of either kind.

This browser example connects an object's position to a signal and sets its radius with a plain value.

```ts
import {
  createApp,
  defineObject,
  defineScene,
  GameObject,
  Graphics,
  GraphicsObject,
  input,
  onInit,
  Scene,
  signal,
} from 'pixora';

class Marker extends GameObject<Graphics> {
  readonly x = input(0);
  readonly radius = input.required<number>();

  constructor() {
    super(new Graphics());
  }

  override onInit(): void {
    this.display.circle(0, 40, this.radius.value).fill(0x55bbff);
  }
}

const playerX = signal(40);

class Play extends Scene {
  override onInit(): void {
    this.add(Marker, { inputs: { x: playerX, radius: 6 } });
  }
}

const MarkerFn = defineObject((host) => {
  const radius = input.required<number>();

  onInit(() => {
    host.add(GraphicsObject, { inputs: { draw: (g) => g.circle(0, 40, radius.value).fill(0x55bbff) } });
  });

  return { radius };
});

const PlayFn = defineScene((host) => {
  onInit(() => {
    host.add(MarkerFn, { inputs: { x: playerX, radius: 6 } });
  });
});

const mount = document.createElement('div');
mount.style.height = '180px';
document.body.append(mount);

const app = await createApp<{ play: undefined }>({ mount });
// Use Play here for the class version.
app.scenes.register('play', PlayFn);
await app.scenes.goTo('play');
playerX.value = 64;
```

Register lifecycle callbacks during setup or class construction. Class methods run first, followed by registrations in order. Destruction runs registrations in reverse order, then the class method. Use `scope.onDestroy` or `DestroyRef` for cleanup that must also run if setup or initialization fails. Only scene preparation can return a promise.

Signal fields named `x`, `y`, `rotation`, `scale`, `alpha`, `visible`, and `tint` queue writes to the corresponding display properties. The built-in sprite and text objects also queue their own property writes. `GraphicsObject` redraws in a scoped effect using its `draw` callback.

Children added in `onInit` finish initializing and start their effects before the parent's `onInit` continues. Children attach in insertion order. Updates visit the frame's starting tree in parent-first order. Destroyed objects are skipped, and additions first update on the next frame. Destroy a game object to release its descendants, effects, registered cleanup, and display. Shared textures remain owned by their caller.

## Layout and UI

Inject `Layout` and call `layout.root(host)` in setup or `layout.root(this)` in a scene or container class. The root uses the logical viewport by default and accepts explicit `bounds`. Register existing direct children through `root.add(object, options)` and nest their children through the returned handles.

Use `bounds: 'viewport'` for backgrounds and `bounds: 'safe-area'` for HUDs. Set `viewport-fit=cover` in the viewport meta tag to let the page extend into the device insets. [Layout and UI](https://pixora.visomi.dev/docs/guides/layout/#keep-huds-inside-the-safe-area)

Use `anchor` and `offset` for overlays, or `direction: 'row'` or `'column'` with padding, gap, and alignment. A size can be a number of logical pixels, `'intrinsic'`, or a percentage of the immediate parent's padded content area. Each option accepts a signal. Handles provide `update`, `invalidate`, `detach`, and the last applied `rect`.

`Panel` is a layout container with a rounded fill or a nine-slice background set by `art: { texture, slice, scale }`. Set `slice` in texture pixels and optionally set `scale` in logical units per texture pixel. `Label` wraps to its allocated width. See the [layout guide](../../apps/web/docs/guides/layout.md) for a complete scene.

`Button` calls `onTap` for a pointer tap, Enter, Space, or screen reader activation. Its accessible name follows `label` unless you supply `accessibleName`. Tab skips disabled buttons and reaches only the topmost modal's buttons while it is open. Browser Tab order continues into the surrounding page. See the [input guide](../../apps/web/docs/guides/input-and-events.md#navigate-buttons).

Set `minFontSize` to let a `Label` or `Button` shrink from its style size. Requires Pixora `1.0.0-beta.1` or later. `Label` fits explicitly sized slot axes and uses its style size outside layout. `Button` fits a single line with 4 logical units per edge and space for the visible icon and its 8-unit gap.

Use `hoverArt`, `pressedArt`, and `disabledArt` to override a button's `art` by state. Add `icon` and optionally `iconSize` to place an image before the caption. Set `label: ''` and supply `accessibleName` for an icon-only button. Your game or `AssetRegistry` owns background and icon textures.

Use `ScrollList` for a scrollable column of items. Requires Pixora `1.0.0-beta.2` or later.

## Events

Use `inject<EventBus<PlayEvents>>(EventBus)` in a field to access the app bus. To give a scene its own bus, register `{ provide: EventBus, useFactory: createEventBus<PlayEvents>, deps: [DestroyRef] }` in its providers. Declare each event name and payload in `PlayEvents`, then call `bus.emit(name, payload)`. Subscribers receive transient messages synchronously. A throwing handler is reported and the remaining handlers still run.

`bus.on` and `bus.once` return unsubscribe functions and use the active scope during construction. Pass `host.scope` or `this.scope` as the last argument when subscribing in a lifecycle callback.

## Input

Declare `readonly keyboard = inject(Input).keyboard` and read `keyboard.isHeld('ArrowRight').value` in updates. Give the game canvas focus by clicking or tabbing to it. Unmodified arrows and Space suppress scrolling on the focused canvas. Text fields and contenteditable elements keep their keyboard input. `onDown` and `onUp` publish before updates, so a press and release in one frame delivers both events while the update sees the key released. Leaving the game's keyboard focus, document hiding, and loss of routing clear held keys.

Set `createApp({ mount, shareButtonKeys: true })` to keep game keys active on this app's focused buttons. Enter (including NumpadEnter), Space, and Tab keep their native behavior. Held keys persist as focus moves between the canvas and its buttons. Requires Pixora `1.0.0-beta.1` or later.

`inject(Input).gestures` exposes `isTouching`, `lastGesture`, and `onGesture` in logical viewport coordinates. `inject(Input).motion` exposes sensor readings and permission state. Call `requestPermission()` from a native click or tap handler, then call `start()` after access is granted.

Call `injectPointer()` in setup or a class field to read `hovered.value` and `pressed.value` and subscribe with `onTap` or `onDrag`. Pointer samples provide object-local `x` and `y` plus a `viewport` point in logical game units. Use `viewport` to follow a drag when the object's parent aligns with the viewport. Tap tolerance is four logical viewport units.

Every drag that starts finishes with one `end` on release or `cancel` on interruption. Clean up drag state on both phases.

Add `VirtualGamepad` to a scene or HUD and read its `direction` and `buttonsPressed` signals. It defaults to fire, jump, action1, and action2. Pass a `buttons` list such as `[{ name: 'fire' }, { name: 'dash', label: 'Dash' }]` to choose the buttons, or pass `[]` for a joystick alone. Add `VirtualJoystick` and `VirtualButton` as separate layout items to place them independently. Their `direction` and `pressed` signals reset when the scene loses input.

When the stack contains a modal, only the top scene receives keyboard, gesture, and pointer input. Otherwise scene views share keyboard and gestures, and Pixi hit-tests in display order. See the [input design](../../docs/architecture/adr/0006-events-input-assets.md) for details.

## Assets and tweens

Declare the manifest in `createApp` and inject the registry in a scene or game object.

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
  textures: { hero: '/art/hero.png' },
  bundles: { play: ['hero'] },
} as const satisfies AssetManifest;

class Play extends Scene {
  readonly assets = inject<AssetRegistry<typeof manifest>>(AssetRegistry);
  readonly heroX = signal(40);

  override async onPrepare(signal: AbortSignal): Promise<void> {
    await this.assets.loadBundle('play', signal);
    this.add(SpriteObject, { inputs: { texture: this.assets.get('hero'), x: this.heroX, y: 80 } });
  }

  override onEnter(): void {
    tween(this.heroX, { to: 160, durationMs: 300, easing: 'ease-out' }, this.scope);
  }
}

const PlayFn = defineScene((host) => {
  const assets = inject<AssetRegistry<typeof manifest>>(AssetRegistry);
  const heroX = signal(40);

  onPrepare(async (abort) => {
    await assets.loadBundle('play', abort);
    host.add(SpriteObject, { inputs: { texture: assets.get('hero'), x: heroX, y: 80 } });
  });

  onEnter(() => {
    tween(heroX, { to: 160, durationMs: 300, easing: 'ease-out' }, host.scope);
  });
});

const mount = document.createElement('div');
mount.style.height = '180px';
document.body.append(mount);
const app = await createApp<{ play: undefined }>({ mount, assets: manifest });
// Use Play here for the class version.
app.scenes.register('play', PlayFn);
await app.scenes.goTo('play');
```

### Asset registry

Use `textures`, `spritesheets`, and `fonts` for PixiJS textures, spritesheets, and web fonts. Each source accepts a URL or PixiJS's unresolved asset options, including format alternatives and parser data. Manifest keys supply the Pixora lookup names. For another installed PixiJS loader, declare its expected result under `assets`, for example `settings: asset<Settings>('/data/settings.json')`. Configure web font names and weights through the source's `data.family` and `data.weights`.

Use `load(key, signal)` or `loadBundle(name, signal)` to acquire assets for a scene. `get(key)` reads a retained result synchronously and throws for unknown or unretained keys. Inject the app view through `app.injector.get<AssetRegistry<typeof manifest>>(AssetRegistry)` when an asset needs to survive for the app's lifetime. Every view reports the app's latest load request through read-only `status` and `progress` signals. Progress counts ready keys in the request. Status is `idle`, `loading`, `loaded`, `aborted`, or `error`.

Abort rejects the request promptly. PixiJS may finish loading in the background, and Pixora releases the result once all references are gone. Failed requests can be retried. Scene exit releases assets after display teardown, and app destruction releases the app view. Apps and scenes share an asset by resolved URL, so use consistent loader options for that URL. PixiJS parsers own their internal resources. Use the spritesheet's `textures` for its frames, and keep resources that a parser unloads with the asset under that parser's ownership. Coordinate direct PixiJS asset calls separately from Pixora's scope lifetimes.

### Tweens

Pass one step or an array of steps to `tween`. A writable signal can hold a number or a plain object of numbers such as `{ x, y, z }`. Each step starts from the current value when its delay expires and publishes new values. `delayMs` and `durationMs` are finite, non-negative milliseconds. Easing supports `linear`, `ease-in`, `ease-out`, `ease-in-out`, or a function from normalized time to interpolation progress. A frame spends any leftover time on subsequent steps.

Setup, field initializers, and constructors use the active object scope. Pass `host.scope` or `this.scope` in lifecycle callbacks. Tweens in the update snapshot advance before their owner's `onUpdate` using the same PixiJS delta. A paused or offstage scene waits for active frames. Awaiting its tween in `onPrepare` keeps the scene offstage and the tween pending until cancellation.

Read `finished` for `'completed'` or `'cancelled'` for the entire sequence. `cancel()`, owner disposal, a replacement tween on the same signal, and interpolation or signal-write failures cancel pending steps. The optional `onComplete` callback runs after a step publishes its final value. Its errors are reported, and async callbacks can finish independently of the sequence.

## Experimental 3D

Install the optional peer with `pnpm add @pixi/3d@^0.2.0` and import `pixora/3d` before calling `createApp`. The view uses the app's renderer, which tries WebGPU first and then WebGL2 by default. Add `View3D` to a 2D scene and add `Container3DObject`, `Mesh3DObject`, `Model3DObject`, and `Camera3DObject` to the view's 3D tree. Use `asset<GltfSource>()` with the scene's asset registry to retain a glTF file. Use `view.anchor()` to project a point onto a 2D HUD after layout. See the [3D guide](https://github.com/visomi-dev/pixora/blob/main/apps/web/docs/guides/optional-3d.md) for a complete example.
