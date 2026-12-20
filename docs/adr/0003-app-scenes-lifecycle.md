# ADR 0003 · App, scenes, and lifecycle

## Status

Proposed

## Context

Games need predictable entry and exit for menus, gameplay, and pause screens. The legacy scene manager supported overlays and cached instances. Each scene now needs the same ownership rules as other game objects.

## Decision

The app manages the renderer, viewport, ticker, and scene stack. Prefer WebGPU with WebGL2 fallback. Report initialization failure if neither backend works.

Register scene factories by key. A TypeScript payload map ties the key to the payload type for scene changes and overlay pushes. A scene is a game object that owns its children and scope. Each entry creates a fresh scope and child injector before running the scene factory in that injection context. Objects created by the scene resolve services from the same injector. See [ADR 0007](0007-dependency-injection.md).

Prepare a scene before activation. On exit, dispose its objects before its services. If preparation fails, dispose the partial scene and keep the current scene active. Serialize transitions and apply stage and input changes at a frame boundary.

An overlay is a scene stacked above the active scene. Route input to the top overlay. A modal overlay also pauses updates below it while keeping those scenes visible. Popping the overlay disposes its scope and restores input and updates according to the remaining stack. Replacing the base scene closes its overlays from top to bottom.

## Consequences

Scene exit gives bindings, listeners, and updates a single cleanup boundary. Games that need state to survive re-entry keep it in app-owned state or pass it in the next payload. Instance caching is deferred.
