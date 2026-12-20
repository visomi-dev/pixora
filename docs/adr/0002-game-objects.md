# ADR 0002 · Game objects instead of components

## Status

Proposed

Direction decided by Michael: Angular-style signal inputs and injection-js.

## Context

Games need explicit control over display objects, child lifetimes, and per-frame behavior. The old library used declarative nodes, a host registry, reconciliation, and islands.

## Decision

Game objects are classes. Each wraps a PixiJS display object such as a `Container` or `Sprite` and owns its children and disposal scope. The optional 3D entry shares this model with `Container3D`.

Declare inputs with `readonly x = input(0)` or `readonly speed = input.required<number>()`. Declare writable local state with `signal()` and derived state with `computed()`. Declare dependencies with `inject(Service)` in readonly fields. Place each named readonly `effect()` field after the methods. See the [player example](../api-sketch.md).

Create objects with `scene.add(Player, { inputs: { x: playerX, speed: 180 } })`. This call uses the scene's injector, adds the object to the scene, and makes the scene responsible for its lifetime. A plain value supplies a constant. A signal stays connected for the object's lifetime. Omit an optional input to use its declared default. Pixora validates supplied keys and required inputs before initialization.

Recommend native Preact signals and `.value` access throughout. Use Preact's writable `Signal<T>` for `signal()` and its read-only computed signals for `computed()` and `input()`. Pixora's input helper records the declaration and connects its source. A private symbol marks input signals and records whether they are required. `add()` infers public input fields from the concrete object type, including inherited fields, and accepts either the field value type or a read-only signal of that type. Native signals work directly with Preact's reactive primitives.

### Construction and lifecycle

Pixora creates the scope and constructs the object synchronously with `runInInjectionContext` using the scene injector. Field initializers can call `inject()`, `input()`, and Pixora's scoped `effect()`. `input()` requires active object construction. Lifecycle hooks and event handlers do not enter the object's construction context. `inject()` requires a synchronous injection context, and creating a scoped effect requires an active scope. Injection-js also supports synchronous provider construction. See [ADR 0007](0007-dependency-injection.md).

Pixora connects inputs and attaches display bindings after field initialization. Read inputs in or after `onInit`. Pixora registers field effects during construction and starts them after `onInit`. Subsequent runs use Preact's effect timing. The object scope owns effect disposal and exposes `onDestroy(cleanup)` for other resources.

| Optional hook  | When it runs                                                                                        |
| -------------- | --------------------------------------------------------------------------------------------------- |
| `onInit()`     | Once after inputs are available. Set up work that needs the initial input values.                   |
| `onUpdate(dt)` | On each active frame. `dt` is elapsed milliseconds. Use it for time-dependent gameplay.             |
| `onDestroy()`  | Once for an initialized object before its scope releases resources. Use it for custom finalization. |

A parent's `onInit` can call `add()`. Each child completes initialization and starts its effects before it attaches and the parent continues. Display children attach in insertion order. If construction, initialization, or attachment fails, dispose the partial scope and any display transferred to `super()`, including children already added by the partial object. The failed child leaves the parent tree unchanged.

Updates traverse a parent-first snapshot of the tree at frame start. Skip objects destroyed before their turn and start updating additions on the next frame. Destruction releases children first, then invokes `onDestroy` for objects whose `onInit` completed, then disposes the scope and display. Display destruction preserves shared textures.

### Display bindings

Pixora connects signal fields named `x`, `y`, `rotation`, `scale`, `alpha`, `visible`, and `tint` to the corresponding display properties. A field can be an input, writable state, or a computed signal. A signal whose corresponding display property is missing fails during initialization. Bindings pass signal values through to the display setters, including vector values on compatible displays. Use one display family per tree. For a bound property, update its signal source to move or restyle the object.

The binding effect queues the latest value for each property. The app applies those writes after updates and before layout. Disposing the object's scope stops the binding and drops its pending writes. See [ADR 0001](0001-reactive-core.md).

## Consequences

Gameplay and UI use the same object and cleanup model. The Angular-style declarations add structure while keeping Preact's signal semantics.
