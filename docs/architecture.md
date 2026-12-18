# Pixora architecture

PixiJS owns rendering, GPU resources, the display tree, and hit testing. Pixora structures game state, object ownership, scenes, and the order of work on the PixiJS ticker. Game code composes Pixora objects and can use the underlying PixiJS display objects directly. This is the VIS-248 target architecture. Decision status is tracked in the [ADR index](adr/).

## Module dependencies

Each row lists direct dependencies. The app wires the modules together through their public contracts and supplies the clock to tweens and the viewport bounds to layout.

| Module                    | Responsibility                                                                       | Allowed dependencies                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Reactive core             | Signals, disposal scopes, and the queue for frame-bound writes                       | `@preact/signals-core`                                                                   |
| Objects                   | Display object ownership, child composition, property bindings, and optional updates | Reactive core, `pixi.js`                                                                 |
| Input and events          | Device state and typed event dispatch                                                | Reactive core, browser APIs, `pixi.js` for pointer integration                           |
| Assets and tweens         | Keyed loading and interpolation                                                      | Reactive core, PixiJS Assets for loading                                                 |
| Layout and UI             | Layout roots and slots, adapters, and 2D UI objects                                  | Reactive core, objects, `pixi.js`, selected layout engine packages inside their adapters |
| App, viewport, and scenes | Renderer, logical viewport, ticker phases, scene transitions, and overlays           | All preceding modules, `pixi.js`                                                         |
| `pixora/3d`               | Experimental wrappers for 3D views and objects                                       | Reactive core, objects, app integration hooks, `pixi.js`, `@pixi/3d`                     |

The optional 3D entry depends on the core. The core entry and its declarations have zero imports or re-exports from the 3D entry or `@pixi/3d`.

## Ownership and disposal

The app owns renderer and ticker resources, long-lived services, and the scene stack. Each scene is a game object with its own scope. Each game object owns its display object, its children, and a scope. Put each binding, listener, subscription, tween, or other disposable in the scope that matches its lifetime.

On scene exit, remove it from input and updates, dispose its scopes and children, then detach and destroy its display objects. Scope disposal is idempotent and cancels queued writes. Async work checks its scope before publishing results. An object releases asset references when disposed. The asset registry controls the lifetime of shared textures.

## Frame order

1. **Input.** Sample device state and dispatch queued input events to the active scene or overlay.
2. **Update.** Run active object updates and advance scoped tweens using ticker delta in milliseconds.
3. **Effects flush.** Coalesce and apply queued PixiJS property writes. Signal state itself updates synchronously under Preact's batching rules.
4. **Layout.** Run one measure, compute, and apply phase for dirty layout roots. Content or viewport changes before this phase can affect the same frame. Invalidations raised during layout wait for the next frame.
5. **Render.** PixiJS renders the resulting stage.

The app runs these phases before PixiJS renders. Scene changes requested during a frame take effect between frames.
