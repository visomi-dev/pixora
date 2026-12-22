# Glossary

| Term                  | Meaning                                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Signal                | A value that tracks who reads it. A write to its `.value` can invalidate computed values and trigger effects.                      |
| Input                 | A read-only signal field declared with `input()`. The creator can supply a plain value or a signal.                                |
| Computed              | A read-only signal derived from other signals. It caches its result until a dependency changes.                                    |
| Effect                | Work that runs when its tracked signals change. It can return cleanup and should belong to a scope.                                |
| Batch                 | A group of signal writes whose dependent effects run after the group completes.                                                    |
| Untracked read        | A signal read that does not register a reactive dependency.                                                                        |
| Injector              | Resolves service and configuration tokens from its providers or its parent.                                                        |
| Injection context     | The synchronous call stack in which `inject()` can resolve a token. Pixora opens it during construction.                           |
| Scope                 | Owns cleanup work for listeners, bindings, tweens, and child scopes. An object can register work with `scope.onDestroy()`.         |
| DestroyRef            | An injectable handle for registering cleanup with an app, scene service, or game object scope.                                     |
| Game object           | A wrapper around a PixiJS display object or 3D node. It owns children and a scope and may update each frame.                       |
| Function definition   | A game object or scene constructor returned by `defineObject` or `defineScene`.                                                    |
| Setup                 | Synchronous per-instance code that captures state and registers lifecycle callbacks. Object setup also returns its public members. |
| Binding               | A connection from a game object's signal field to a display property. Pixora applies writes during the frame's binding flush.      |
| Lifecycle hooks       | Optional class methods or registered callbacks that Pixora calls after input setup, during active frames, or before disposal.      |
| Scene                 | A root game object for a screen or game mode. Each entry owns a fresh object tree and service scope.                               |
| Overlay               | A scene above the base scene. A modal pauses updates below it and gives the top scene exclusive input while preserving visibility. |
| Example shooter       | Lantern Harbor, the playable fixed-shooter reference game.                                                                         |
| Viewport              | The logical drawing area, with resize and fit modes and read-only size, scale, and orientation signals.                            |
| Layout root           | An opt-in layout tree owned by a scene or container object. Its bounds come from the logical viewport or a supplied rectangle.     |
| Layout slot           | The rectangle a layout root or parent allocates to an item. A wrapper container positions that item.                               |
| Intrinsic size        | The size content asks for when its parent has yet to assign a slot.                                                                |
| Layout engine adapter | The contract that translates Pixora layout options and measurements into parent-local rectangles.                                  |
| View3D                | A 2D PixiJS display object that renders its own 3D tree through its own camera.                                                    |
| Ticker                | The PixiJS frame clock that drives updates, binding flush, layout, and rendering.                                                  |
| Event bus             | Dispatches typed transient messages to current subscribers. A scene can provide its own bus.                                       |
| Input view            | A scene or app’s lazy keyboard, gesture, and motion services. The scene stack controls keyboard and gesture routing.               |
| Input phase           | The part of a tick that publishes captured device and pointer events before game object updates.                                   |
| Pointer interaction   | An object-scoped binding for hover, press, tap, and drag using the display’s local coordinates.                                    |
| Asset registry        | A typed view of an app manifest. It retains loaded assets for an app or scene scope and reports app-wide load status.              |
| Asset bundle          | A named set of manifest keys that a scope loads in one request.                                                                    |
| Tween                 | Interpolates a writable signal over active ticker time. Multiple steps can run in one sequence owned by a game object.             |
