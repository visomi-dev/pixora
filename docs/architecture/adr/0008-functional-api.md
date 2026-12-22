# ADR 0008 · Functional game objects and scenes

## Status

Proposed

## Context

Pixora uses classes for objects and scenes. Game code declares inputs, injects services, and creates scoped effects during construction. VIS-277 proposes a function style with the same features and app integration. See [ADR 0002](0002-game-objects.md), [ADR 0003](0003-app-scenes-lifecycle.md), and the [API sketch](../../api-sketch.md).

## Decision

Add first-class function definitions alongside classes. Keep explicit object composition and the shared runtime. Both styles use `createApp`, providers, `add`, and the scene manager. Use signal declarations for bindings and `inject()` for dependencies. The API omits `obj.bind` and decorators.

### Proposed API

These signatures show the proposed types. `FunctionalObject<Base, Members>` describes an instance with the base's display and public API, updated with the returned members under the collision rules below.

```ts
declare function defineObject<Base extends GameObject, Members extends object>(
  base: new () => Base,
  setup: (host: Base) => Members,
): new () => FunctionalObject<Base, Members>;

declare function defineObject<Members extends object>(
  setup: (host: ContainerObject) => Members,
): new () => FunctionalObject<ContainerObject, Members>;

declare function defineScene<Payload = undefined>(setup: (host: Scene<Payload>) => undefined): new () => Scene<Payload>;
```

The setup-only object form uses `ContainerObject`. Scene setup uses closures, with no returned record.

Choose a concrete zero-argument base such as `ContainerObject`, `SpriteObject`, `TextObject`, `GraphicsObject`, `Panel`, or a custom class. Setup receives the actual game object, typed as its base. The host exposes the typed display, scope, `add`, and inherited public inputs. A scene host also exposes its typed payload during setup. Pass the host to `Layout.root(host)` for layout ownership. Use `add` in `onInit` or later.

Run setup synchronously once per instance, after the base constructor and field initializers. Install returned members as own data properties before input connection and display binding. Setup and class field initializers share the construction scope and injector. A helper such as `injectPointer()` can use the established display and scope in either style. Use captured dependencies and explicit scope ownership in lifecycle and event callbacks. Callbacks run outside construction. See [ADR 0007](0007-dependency-injection.md).

The opaque constructors fit the existing `new () => T` contract of `add` and the internal `createRootObject`. A generated scene extends `Scene` so the scene manager recognizes it through `source.prototype instanceof Scene`. Register it under the same key and provider options as a class. The app's scene map checks the payload in `register`, `goTo`, and `push`. Pass scene data through the payload in both styles.

### Examples

The object example declares a required signal input. The scene example supplies it and owns the layout root. The same scene registration accepts `Play` or `PlayFn` for a key whose payload is `PlayPayload`.

```ts
import { ContainerObject, GraphicsObject, inject, input, Layout, Scene } from 'pixora';
import { defineObject, defineScene, onInit } from 'pixora'; // Proposed exports.

class Beacon extends ContainerObject {
  readonly radius = input.required<number>();

  override onInit(): void {
    this.add(GraphicsObject, {
      inputs: { draw: (g) => g.circle(0, 0, this.radius.value).fill(0xffbb55) },
    });
  }
}

const BeaconFn = defineObject(ContainerObject, (host) => {
  const radius = input.required<number>();

  onInit(() => {
    host.add(GraphicsObject, { inputs: { draw: (g) => g.circle(0, 0, radius.value).fill(0xffbb55) } });
  });

  return { radius };
});

type PlayPayload = { radius: number };

class Play extends Scene<PlayPayload> {
  private readonly layout = inject(Layout);

  override onInit(): void {
    this.layout.root(this).add(this.add(Beacon, { inputs: { radius: this.payload.radius } }));
  }
}

const PlayFn = defineScene<PlayPayload>((host) => {
  const layout = inject(Layout);

  onInit(() => {
    layout.root(host).add(host.add(BeaconFn, { inputs: { radius: host.payload.radius } }));
  });
});
```

### Lifecycle and ordering

Propose `onInit(fn)`, `onUpdate(fn)` with `dt` in milliseconds, and `onDestroy(fn)`. Also propose scene-only `onPrepare(fn)` with an `AbortSignal`, and `onEnter(fn)`, `onExit(fn)`, `onPause(fn)`, and `onResume(fn)`. Only preparation can return a promise. Register during synchronous construction in either style. Helpers can each register callbacks without coordinating return keys or merging hook records. Use the class hook names and argument types.

| Phase             | Order in both styles                                                                                                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Construction      | Create the scope and injector. Run class fields and the constructor, then setup and member installation for a function definition.                                                                                   |
| Initialization    | Connect inputs, install display bindings, call `onInit`, and start construction effects. Bindings can queue writes before `onInit`. A child added in `onInit` initializes and starts its effects before it attaches. |
| Scene preparation | Run `onPrepare` offstage after initialization. Await each callback in turn with the same abort signal.                                                                                                               |
| Scene stack       | Attach and commit the prepared scene before its `onEnter`. Use `onPause` and `onResume` when modal blocking changes.                                                                                                 |
| Frame             | Publish input, then traverse active objects parent first. Advance each object's tweens before its `onUpdate`. Flush display writes, apply layout, then render.                                                       |
| Scene exit        | Remove the scene from updates and abort preparation before `onExit`. Destroy the tree before releasing scene services. Only entered scenes get `onExit`.                                                             |
| Destruction       | Destroy children, call `onDestroy` for initialized objects, then dispose the scope and display. Scope cleanups also release resources acquired before initialization completes.                                      |

For each hook, run the class method first, then registrations in registration order. For destruction, run registrations in reverse order, then the class method. Stop initialization or preparation on failure. During updates, stack notifications, and destruction, attempt the remaining eligible callbacks and use the existing error reporting or cleanup path. Use `scope.onDestroy` or `DestroyRef` for resources acquired during setup. The proposed `onDestroy(fn)` registers a lifecycle hook with the same timing as the class method.

### Types, mixing, and errors

- The returned record supplies public member names and types. Keep private state in closures. Each input declared in object setup must appear under exactly one returned key. The connector discovers inputs by matching signals to own fields. Reject an omitted or aliased input so each declaration has one public name. Use `signal` for private state. Inherited inputs keep their names.
- Infer accepted inputs from the effective instance type. Preserve inherited inputs and display types. Required inputs must be supplied. Optional inputs use their defaults if omitted. Accept a plain value or a compatible read-only signal and reject unknown keys. Read inputs in `onInit` or later. Required inputs throw if read before connection.
- Reject collisions with existing fields, protected runtime members, and lifecycle hooks unless the base explicitly allows replacing that automatically bound input. Start with safe fields such as `ContainerObject.x`. Require a signal whose value fits the base field. Use the setup variable for the replacement signal. Infer the new input type from the returned member. Reject captured bindings such as `SpriteObject.anchor`. Its constructor binds the original signal before setup can replace it. Diagnose collisions in TypeScript where visible and validate them at construction.
- Mix class and function children under either kind of parent. Both use the same scopes, bindings, tweens, layout, and input. Keep display families separate. Import 3D bases from `pixora/3d` and add 3D children through the 3D tree, including through `View3D.add`. Layout keeps its 2D host and direct-child rules. See [ADR 0004](0004-layout-wrapper.md), [ADR 0005](0005-optional-3d.md), and [ADR 0006](0006-events-input-assets.md).
- Reject async setup, non-record object results, hook registration outside construction, and scene-only hooks on ordinary objects. Keep the existing errors for unknown and missing inputs and incompatible displays. Route setup and initialization failures through the existing cleanup for partial objects and scenes.
- Treat generated definitions as final and reject subclassing at construction. Setup cannot override protected members or access private fields. Use a class for protected extension, private fields, or a custom display constructor. Share behavior with setup helpers or child objects.

### Verification

A disposable spike wrapped the current source. TypeScript checked the examples, required and unknown inputs in `add` including an overridden `x`, and payloads in `register` and `goTo`. A headless run checked injection, pointer helper setup, class/function mixing, and the order from construction through connected input reads in `onInit`, effects, update, destruction, and scope cleanup. It registered and entered a generated scene and reproduced the captured sprite anchor binding. Public overloads and error checks, hook registration from class fields, async scene hooks, rendering, layout, and 3D parity still need implementation tests. See the [object runtime](../../../libs/core/src/objects/game-object.ts) and [scene manager](../../../libs/core/src/scenes/scene-manager.ts).

## Alternatives considered

- **Return hooks in the record.** Discovering one callback per name is simple. Helpers would have to coordinate names and combine callbacks to control ordering. Keep the record for public members and register hooks separately.
- **Use a separate functional node and runtime.** This would duplicate ownership and frame behavior or require adapters at every boundary. Use the existing object tree.
- **Use JSX or components.** That would restore the superseded component model. Keep explicit creation with `add`. See [ADR 0002](0002-game-objects.md).
- **Pass input names as strings.** This would repeat names already present in the returned record and allow them to disagree. Use record keys and the existing input signals.

## Consequences

Both styles can use the same gameplay, UI, and service APIs. Function definitions add a supported way to compose behavior with closures. Pixora must maintain member validation, hook ordering, and type parity alongside the class API.

The owner must accept this ADR before implementation. After acceptance, add equivalent public API tests for lifecycle, signal inputs, injection, and disposal. Show every documentation example in both forms. Convert part of Lantern Harbor to functional style. Start with the pause scene, which uses layout, scoped keyboard input, and class-based UI children. See [Lantern Harbor's menu scenes](../../../apps/web/lantern-harbor/src/scenes/menu-scenes.ts).

## Open questions

- **Should setup-only object definitions default to a container?** Recommend `ContainerObject` for ordinary 2D objects and an explicit base for other displays.
- **Which inherited inputs should setup be able to replace?** Recommend explicit permission for audited fields on each base. Start with automatically bound transforms such as `ContainerObject.x` and leave captured inputs alone.
- **Should lifecycle registration also work in class construction?** Recommend one construction-time registration API for both styles so reusable helpers can own their hooks.
- **Should scenes return public members or take a custom base in the first release?** Recommend closure-only setup on `Scene<Payload>`. Use class scenes for inheritance and the payload map for typed scene data.
