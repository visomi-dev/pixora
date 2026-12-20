# ADR 0003 · App, scenes, and lifecycle

## Status

Proposed

## Context

Games need predictable entry and exit for menus, gameplay, and pause screens. The legacy scene manager supported overlays and cached instances. Each scene now needs the same ownership rules as other game objects.

## Decision

The app owns the PixiJS application, private ticker, viewport, and scene stack. Try WebGPU first, then WebGL with `preferWebGLVersion: 2`. Games can select one backend explicitly. If initialization fails, release the resources the app acquired and reject with the renderer error as a cause.

The viewport defaults to `resize` mode, where the mount's content size is the logical size. In `fit` mode, scale and center the fixed design size in a dedicated scene container and clip to the design bounds. Observe mount size with ResizeObserver and apply the latest size and device pixel ratio on the ticker. A collapsed mount suspends rendering until it has a drawable area. Canvas density is independent of logical coordinates.

Register a scene class with `app.scenes.register('play', Play, { providers })`. A synchronous factory can also return a new scene from the same construction context. The app's payload map ties each key to its payload for `goTo` and `push`. `Play extends Scene<PlayPayload>` reads `this.payload`, which is available during construction. Each entry creates a fresh service scope and child injector. The scene and its objects share scene providers, while each object has its own scope and object-local DestroyRef. See [ADR 0007](0007-dependency-injection.md).

Transitions are FIFO. Start at most one transition per frame boundary and commit it when ready at a frame boundary before updates. Construct the scene and run `onInit` and its declared effects offstage. Then run optional `onPrepare(signal)`, which can return a promise. While it waits, the current stack keeps updating and rendering. If preparation fails, dispose the partial scene and reject the transition. Hooks can enqueue navigation for a later frame. Preparation should await its own work, since a queued transition can only start after the current one finishes.

Once a scene enters the stack, call `onEnter`. Remove an exiting scene from the update stack, abort its preparation signal, call `onExit`, destroy its object tree, dispose scene services, and release references to the scene injector. Replacing the base scene closes overlays from top to bottom. A modal overlay pauses updates for all scenes below it while keeping them visible. `onPause` and `onResume` fire when an entry's paused state changes. The read-only stack signal lists the base and overlays in drawing order. When the stack contains a modal overlay, the top scene receives input. See [ADR 0006](0006-events-input-assets.md).

The app uses PixiJS `deltaMS` for updates. It reflects the ticker's elapsed-time cap and speed. A thrown update is reported to the console after the remaining objects have updated, and the app continues to flush bindings and render. Errors from enter, exit, pause, and resume are reported to the console while the stack change completes. The first render of an activated scene follows a binding flush. See [PixiJS Ticker](https://pixijs.download/v8.23.0/docs/ticker.Ticker.html).

Destroying the app rejects queued and in-progress transitions and aborts pending preparation. Teardown closes the scenes before releasing app services and PixiJS resources. Destruction requested during a tick finishes as the frame callback unwinds.

## Consequences

Scene exit gives bindings, listeners, and updates a single cleanup boundary. Games that need state to survive re-entry keep it in app-owned state or pass it in the next payload. Instance caching is deferred.
