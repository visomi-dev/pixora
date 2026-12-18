# Pixora architecture

PixiJS owns rendering, GPU resources, the display tree, and hit testing. Pixora structures game state, object ownership, scenes, and the order of work on the PixiJS ticker. Game code composes Pixora objects and can use the underlying PixiJS display objects directly. This is the VIS-248 target architecture. Decision status is tracked in the [ADR index](adr/).

## Module dependencies

Each row lists direct dependencies. The app wires the modules together through their public contracts and supplies the clock to tweens and the viewport bounds to layout.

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

The app owns the renderer, ticker, app injector, and scene stack. The app injector provides the ticker, viewport, input, assets, event bus, and scene manager. Each scene has a child injector for its services. Pixora constructs objects inside their scene's injection context. See [ADR 0007](adr/0007-dependency-injection.md).

Each game object owns its display object, children, and disposal scope. Its declared inputs and state signals drive display bindings. Put bindings, listeners, subscriptions, and tweens in the scope that matches their lifetime. See [ADR 0002](adr/0002-game-objects.md).

On scene exit, stop input and updates. Dispose its objects, then release scene services and the injector. Scope disposal is idempotent and cancels queued writes. Async work checks its scope before publishing results. Objects release asset references on disposal. The asset registry controls the lifetime of shared textures.

## Frame order

1. **Input.** Sample device state and dispatch queued input events to the active scene or overlay.
2. **Update.** Run active object updates and advance scoped tweens using ticker delta in milliseconds.
3. **Effects flush.** Coalesce and apply queued PixiJS property writes. Signal state itself updates synchronously under Preact's batching rules.
4. **Layout.** Run one measure, compute, and apply phase for dirty layout roots. Content or viewport changes before this phase can affect the same frame. Invalidations raised during layout wait for the next frame.
5. **Render.** PixiJS renders the resulting stage.

The app runs these phases before PixiJS renders. Scene changes requested during a frame take effect between frames.

The example shooter exercises these phases with playable scenes and a pause overlay. Its menus and HUD are the layout and visual acceptance fixtures. See the [product requirements](prd.md#reference-game).
