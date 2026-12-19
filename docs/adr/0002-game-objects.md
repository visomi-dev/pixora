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

Recommend native Preact signals and `.value` access throughout. Use Preact's writable `Signal<T>` for `signal()` and its read-only computed signals for `computed()` and `input()`. Pixora's input helper records the declaration and connects its source. A private type marker can distinguish creator inputs from other read-only signals. Native signals work directly with Preact's reactive primitives.

### Construction and lifecycle

Pixora creates the scope and constructs the object synchronously with `runInInjectionContext` using the scene injector. Field initializers can call `inject()`, `input()`, and Pixora's scoped `effect()`. For game objects these calls require an active construction context and throw outside it, including in lifecycle hooks, event handlers, and after `await`. Injection-js also supports synchronous provider construction. See [ADR 0007](0007-dependency-injection.md).

Pixora connects inputs after field initialization. Read inputs in or after `onInit`. Pixora registers effects during construction and starts them after `onInit`. Subsequent runs use Preact's effect timing. The object scope owns effect disposal and exposes `onDestroy(cleanup)` for other resources.

| Optional hook  | When it runs                                                                                        |
| -------------- | --------------------------------------------------------------------------------------------------- |
| `onInit()`     | Once after inputs are available. Set up work that needs the initial input values.                   |
| `onUpdate(dt)` | On each active frame. `dt` is elapsed milliseconds. Use it for time-dependent gameplay.             |
| `onDestroy()`  | Once for an initialized object before its scope releases resources. Use it for custom finalization. |

If construction or initialization fails, dispose the partial scope and display resources.

### Display bindings

Pixora connects signal fields named `x`, `y`, `rotation`, `scale`, `alpha`, `visible`, and `tint` to the corresponding PixiJS properties. A field can be an input, writable state, or a computed signal. The field supplies the initial value and subsequent changes. For a bound property, update its signal source to move or restyle the object.

The binding effect queues the latest value for each property. The app applies those writes after updates and before layout. Disposing the object's scope stops the binding and drops its pending writes. See [ADR 0001](0001-reactive-core.md).

## Consequences

Gameplay and UI use the same object and cleanup model. The Angular-style declarations add structure while keeping Preact's signal semantics.

## Open question

- Can a type marker on native read-only signals give `scene.add` precise input keys and required fields, including inherited fields, with clear TypeScript errors?
