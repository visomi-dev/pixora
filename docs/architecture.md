# Pixora architecture

PixiJS owns rendering, GPU resources, the display tree, and hit testing. Pixora structures game state, object ownership, scenes, and the order of work on the PixiJS ticker. Game code composes Pixora objects and can use the underlying PixiJS display objects directly. This is the VIS-248 target architecture. Decision status is tracked in the [ADR index](adr/).

## Module dependencies

Each row lists direct dependencies. The app wires the modules together. The ticker will supply the clock to tweens and the viewport will supply bounds to layout.

| Module                    | Responsibility                                                                     | Allowed dependencies                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Reactive core             | Signals, disposal scopes, and the queue for frame-bound writes                     | `@preact/signals-core`                                                                   |
| Dependency injection      | Provider registration, injector hierarchy, and synchronous construction context    | Reactive core, `injection-js`                                                            |
| Objects                   | Display ownership, signal inputs, child composition, bindings, and lifecycle hooks | Reactive core, dependency injection, `pixi.js`                                           |
| Input and events          | Device state and typed event dispatch                                              | Reactive core, browser APIs, `pixi.js` for pointer integration                           |
| Assets and tweens         | Keyed loading and interpolation                                                    | Reactive core, PixiJS Assets for loading                                                 |
| Layout and UI             | Layout roots and slots, adapters, and 2D UI objects                                | Reactive core, objects, `pixi.js`, selected layout engine packages inside their adapters |
| App, viewport, and scenes | Renderer, logical viewport, ticker phases, scene transitions, and overlays         | All preceding modules, `pixi.js`                                                         |
| `pixora/3d`               | Experimental wrappers for 3D views and objects                                     | Reactive core, objects, app integration hooks, `pixi.js`, `@pixi/3d`                     |

The optional 3D entry depends on the core. The core entry and its declarations have zero imports or re-exports from the 3D entry or `@pixi/3d`.

## Ownership and disposal

The app owns the renderer, ticker, app injector, and scene stack. The app injector provides `AppTicker`, `Viewport`, and `SceneManager`. Each scene entry has a child injector for its services. Pixora constructs scene classes and their objects inside an injection context that can resolve scene and app providers. See [ADR 0007](adr/0007-dependency-injection.md).

Each game object owns its display object, children, and disposal scope. Its declared inputs and state signals drive display bindings. Put bindings, listeners, subscriptions, and tweens in the scope that matches their lifetime. See [ADR 0002](adr/0002-game-objects.md).

On scene exit, stop updates and call `onExit`. Dispose the objects, then the scene service scope and references to the scene injector. App services are disposed after all scenes. Scope disposal is idempotent and cancels queued writes. Scene preparation receives an AbortSignal and should check it before using its results. The future asset registry will control the lifetime of shared textures.

## Frame order

At the start of each tick, apply any pending viewport size or resolution and advance the oldest scene transition. A transition requested during a frame can start on the next tick. An asynchronously prepared scene enters only at a frame boundary. Resize updates the renderer and dedicated scene container without recreating scenes.
The frame phases are ordered as follows. VIS-251 implements update, binding flush, and render.

1. **Input (VIS-252).** Sample device state and dispatch queued input events.
2. **Update.** Run active objects in parent-first snapshot order using PixiJS `deltaMS`, capped and speed-scaled. Report thrown updates to the console and continue the frame. Scoped tweens will join this phase in VIS-253.
3. **Binding flush.** Coalesce and apply queued PixiJS property writes. Signal state itself updates synchronously under Preact's batching rules.
4. **Layout (VIS-254).** Run one measure, compute, and apply phase for dirty layout roots. Content or viewport changes before this phase can affect the same frame. Invalidations raised during layout wait for the next frame.
5. **Render.** PixiJS renders the resulting stage.

The app owns the ticker callback that renders after the binding flush. The planned example shooter will exercise these phases with playable scenes and a pause overlay. Its menus and HUD will serve as layout and visual acceptance fixtures. See the [product requirements](prd.md#reference-game).
