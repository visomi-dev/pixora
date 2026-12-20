# Pixora

Pixora is a TypeScript library for building web games with PixiJS v8. Its API is being rebuilt around signals and game objects.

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

Effects created in `scope.run()` start immediately. Effects declared in game object fields start after initialization. The owning scope disposes both. An effect may return a cleanup for its current run. Use `scope.createChild()` for a nested lifetime and `scope.onDestroy()` for other resources.

## Game objects

Extend `GameObject<Display>` to own a PixiJS display object. `ContainerObject`, `SpriteObject`, `TextObject`, and `GraphicsObject` use an `Object` suffix so they can be imported alongside their corresponding PixiJS classes.

Declare inputs as public readonly fields with `input(defaultValue)` or `input.required<T>()`. Pass constants or Preact signals in `add(Type, { inputs })`. Read input values in `onInit` or later. A plain object with a `.value` property is a constant.

This example can run from `libs/pixora/src` in the workspace. It uses the internal root factory and frame queue to stand in for the app and scene runtime.

```ts
import { Graphics } from 'pixi.js';

import { ContainerObject, createInjector, GameObject, input, signal } from './index.js';
import { createRootObject } from './objects/game-object.js';
import { FrameWriteQueue } from './reactive/frame-write-queue.js';

class Marker extends GameObject<Graphics> {
  readonly x = input(0);
  readonly radius = input.required<number>();

  constructor() {
    super(new Graphics());
  }

  override onInit(): void {
    this.display.circle(0, 0, this.radius.value).fill(0x55bbff);
  }
}

const queue = new FrameWriteQueue();
const stage = createRootObject(ContainerObject, { injector: createInjector([]), queue });
const playerX = signal(40);
const marker = stage.add(Marker, { inputs: { x: playerX, radius: 6 } });

playerX.value = 64;
queue.flush();
console.log(marker.display.x); // 64
stage.destroy();
```

Signal fields named `x`, `y`, `rotation`, `scale`, `alpha`, `visible`, and `tint` queue writes to the corresponding display properties. The built-in sprite and text objects also queue their own property writes. `GraphicsObject` redraws in a scoped effect using its `draw` callback.

Children added in `onInit` finish initializing and start their effects before the parent's `onInit` continues. Children attach in insertion order. Updates visit the frame's starting tree in parent-first order. Destroyed objects are skipped, and additions first update on the next frame. Destroy a game object to release its descendants, effects, registered cleanup, and display. Shared textures remain owned by their caller.

See the [Pixora repository](https://github.com/visomi-dev/pixora) for development instructions and project history.
