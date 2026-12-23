# Architecture decision records

| ADR                                                                          | Status   |
| ---------------------------------------------------------------------------- | -------- |
| [0001 · Reactive core on @preact/signals-core](0001-reactive-core.md)        | Accepted |
| [0002 · Game objects instead of components](0002-game-objects.md)            | Accepted |
| [0003 · App, scenes, and lifecycle](0003-app-scenes-lifecycle.md)            | Accepted |
| [0004 · Layout wrapper over a swappable engine](0004-layout-wrapper.md)      | Accepted |
| [0005 · Optional 3D through @pixi/3d](0005-optional-3d.md)                   | Accepted |
| [0006 · Events, input, and assets carried over](0006-events-input-assets.md) | Accepted |
| [0007 · Dependency injection](0007-dependency-injection.md)                  | Accepted |
| [0008 · Functional game objects and scenes](0008-functional-api.md)          | Accepted |
| [0009 · Re-export PixiJS from Pixora](0009-pixi-reexports.md)                | Accepted |
| [0010 · On-demand rendering](0010-on-demand-rendering.md)                    | Accepted |
| [0011 · Optional sound through @pixi/sound](0011-optional-sound.md)          | Accepted |
| [0012 · Accessible buttons](0012-accessible-buttons.md)                      | Accepted |

Michael accepted ADRs 0002–0007 on 2026-12-20. Michael accepted ADR 0008 on 2026-12-22.
Michael accepted ADRs 0011 and 0012 on 2026-12-23.

## Legacy decisions

| Legacy ADR                                                                                 | Outcome    | VIS-248 decision                                                                                                                    |
| ------------------------------------------------------------------------------------------ | ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| [0001 · Reactive core](../../legacy/adr/0001-reactive-core.md)                             | Adapted    | [0001](0001-reactive-core.md) keeps signals and delegates their implementation to Preact.                                           |
| [0002 · Scene lifecycle](../../legacy/adr/0002-scene-lifecycle.md)                         | Adapted    | [0003](0003-app-scenes-lifecycle.md) brings scenes and overlays into game object ownership and adds typed payloads.                 |
| [0003 · Component model](../../legacy/adr/0003-component-model.md)                         | Superseded | [0002](0002-game-objects.md) uses game objects for visual composition.                                                              |
| [0004 · Layout engine](../../legacy/adr/0004-layout-engine.md)                             | Adapted    | [0004](0004-layout-wrapper.md) starts with anchors and stacks behind an adapter.                                                    |
| [0005 · Event bus](../../legacy/adr/0005-event-bus.md)                                     | Kept       | [0006](0006-events-input-assets.md) retains the typed bus and scoped subscriptions.                                                 |
| [0006 · Entity model](../../legacy/adr/0006-entity-model.md)                               | Adapted    | [0002](0002-game-objects.md) brings the visual root and optional update into the game object.                                       |
| [0007 · Animation strategy](../../legacy/adr/0007-animation-strategy.md)                   | Adapted    | [0006](0006-events-input-assets.md) gives scoped tweens a place in the app ticker.                                                  |
| [0008 · Asset strategy](../../legacy/adr/0008-asset-strategy.md)                           | Adapted    | [0006](0006-events-input-assets.md) keeps the keyed registry and exposes loading state as signals.                                  |
| [0009 · Declarative runtime](../../legacy/adr/0009-declarative-runtime.md)                 | Superseded | [0002](0002-game-objects.md) uses explicit object composition. [0001](0001-reactive-core.md) schedules property writes.             |
| [0010 · Unified Pixora API](../../legacy/adr/0010-unified-pixora-api.md)                   | Superseded | [0003](0003-app-scenes-lifecycle.md) defines app creation and [0002](0002-game-objects.md) covers object construction.              |
| [0011 · Gameplay subtree boundaries](../../legacy/adr/0011-gameplay-subtree-boundaries.md) | Superseded | [0002](0002-game-objects.md) and [0003](0003-app-scenes-lifecycle.md) make HUD and gameplay ordinary scoped objects within a scene. |

[ADR 0007](0007-dependency-injection.md) replaces the [legacy service registry](../../legacy/specs/services.md) with app and scene injectors.
