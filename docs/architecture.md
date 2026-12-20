# Pixora architecture

PixiJS owns rendering, GPU resources, the display tree, and hit testing. Pixora structures game state, object ownership, scenes, and the order of work on the PixiJS ticker. Game code composes Pixora objects and can use the underlying PixiJS display objects directly. This is the VIS-248 target architecture. Decision status is tracked in the [ADR index](adr/).

## Module dependencies

Each row lists direct dependencies. The app wires the modules together. The ticker supplies the clock to tweens.

| Module                    | Responsibility                                                                     | Allowed dependencies                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Reactive core             | Signals, disposal scopes, and the queue for frame-bound writes                     | `@preact/signals-core`                                                                   |
| Dependency injection      | Provider registration, injector hierarchy, and synchronous construction context    | Reactive core, `injection-js`                                                            |
| Objects                   | Display ownership, signal inputs, child composition, bindings, and lifecycle hooks | Reactive core, dependency injection, `pixi.js`                                           |
| Input and events          | Device state, pointer bindings, and typed event dispatch                           | Reactive core, dependency injection, object construction, browser APIs, `pixi.js`        |
| Assets                    | Typed manifests, scoped references, and status signals                             | Reactive core, dependency injection, PixiJS Assets                                       |
| Tweens                    | Ticker-driven interpolation and sequences                                          | Reactive core                                                                            |
| Layout and UI             | Layout roots and slots, adapters, and 2D UI objects                                | Reactive core, objects, `pixi.js`, selected layout engine packages inside their adapters |
| App, viewport, and scenes | Renderer, logical viewport, ticker phases, scene transitions, and overlays         | All preceding modules, `pixi.js`                                                         |
| `pixora/3d`               | Experimental wrappers for 3D views and objects                                     | Reactive core, objects, app integration hooks, `pixi.js`, `@pixi/3d`                     |

VIS-254 will implement layout next. The [experimental 3D entry](adr/0005-optional-3d.md) is also awaiting implementation. It will depend on the core. The core entry and its declarations must have zero imports or re-exports from the 3D entry or `@pixi/3d`.

## Ownership and disposal

The app owns the renderer, ticker, app injector, and scene stack. The app injector provides `AppTicker`, `Viewport`, `SceneManager`, `Input`, `EventBus`, and `AssetRegistry`. Each scene entry has a child injector with its own lazy input and asset views. It inherits the app event bus by default. Pixora constructs scene classes and their objects inside an injection context that can resolve scene and app providers. See [ADR 0007](adr/0007-dependency-injection.md).

Each game object owns its display object, children, and disposal scope. Its declared inputs and state signals drive display bindings. Put bindings, listeners, subscriptions, and tweens in the scope that matches their lifetime. See [ADR 0002](adr/0002-game-objects.md).

On scene exit, stop updates and call `onExit`. Dispose the objects, then the scene service scope and references to the scene injector. App services are disposed after all scenes. Scope disposal is idempotent and cancels queued writes. Pass the scene preparation signal to asset loads. A registry view holds its successfully loaded assets until the scene or app service scope is disposed. The shared cache tracks references by PixiJS's resolved loader URL across all Pixora apps. A new load waits for any unload of that URL to finish. Upon scene replacement, the incoming scene acquires its references during preparation, while the outgoing scene still owns its references.

## Frame order

At the start of each tick, apply any pending viewport size or resolution and advance the oldest scene transition. A transition requested during a frame can start on the next tick. An asynchronously prepared scene enters only at a frame boundary. Resize updates the renderer and dedicated scene container without recreating scenes.
The app runs input, update, binding flush, and render in that order. Layout will run between binding flush and render.

1. **Input.** Publish queued device and pointer events in capture order. Drop records from views that lost routing during the scene transition. A down and up in the same frame both reach subscribers, and updates read the final held state.
2. **Update.** Run active objects in parent-first snapshot order using PixiJS `deltaMS`, capped and speed-scaled. In each update slot, advance the object's snapshotted tweens before calling `onUpdate`. A modal pauses both for scenes below it. Report thrown updates to the console and continue the frame.
3. **Binding flush.** Coalesce and apply queued PixiJS property writes. Signal state itself updates synchronously under Preact's batching rules.
4. **Layout (VIS-254).** Run one measure, compute, and apply phase for dirty layout roots. Content or viewport changes before this phase can affect the same frame. Invalidations raised during layout wait for the next frame.
5. **Render.** PixiJS renders the resulting stage.

With a modal in the stack, the top scene receives keyboard, gestures, and Pixora pointer events. The app suspends its own keyboard and gesture view and blocks Pixi hit testing and saved pointer targets in other scenes. Without a modal, scene views share keyboard and gesture input, and Pixi hit-tests in display order. See [ADR 0006](adr/0006-events-input-assets.md).

The app owns the ticker callback that renders after the binding flush. The playable [example shooter](../apps/example-shooter/) exercises the implemented frame phases and scene transitions, including a pause overlay. Its menus and HUD use explicit coordinates until the layout API (VIS-254) is available. See the [product requirements](prd.md#reference-game).
