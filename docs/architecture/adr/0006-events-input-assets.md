# ADR 0006 · Events, input, and assets carried over

## Status

Accepted

## Context

The legacy library shipped device input, typed events, tweens, keyed assets, and viewport tracking. Games still need those features with the new state and ownership model.

## Decision

### Events and scope ownership

The app injector owns one `EventBus`. Games use `inject<EventBus<PlayEvents>>(EventBus)` for typed event names and payloads. A scene can provide a fresh bus with `{ provide: EventBus, useFactory: createEventBus<PlayEvents>, deps: [DestroyRef] }`. The scene service scope clears and closes that bus on exit.

Messages dispatch synchronously in subscription order. `on` and `once` return unsubscribe functions. An explicit scope takes precedence over the active synchronous scope, which is available in object fields and constructors. In a lifecycle method, pass `this.scope` for object ownership. Without either scope, a subscription lasts until unsubscribe, delivery for `once`, or bus cleanup. Handler failures are reported and dispatch continues. Removing a subscriber during dispatch skips it if its turn is still pending. Subscribers added during dispatch join the next emission.

### Input and routing

`inject(Input)` resolves the scene's view or the app view from the app injector. The keyboard and gesture getters attach their listeners on first access. Device motion attaches its listeners on `start()`. Scene exit releases its input services, and app teardown releases the app view. Motion permission is explicit. On iOS, request it directly from a native user gesture and call `start()` after permission has been granted.

DOM and Pixi listeners capture events for publication in the input phase, after scene transitions and before updates. A down and up within a tick both deliver, and each handler can read the state for its transition. An update reads the state after both transitions. Events captured during input publication wait for the next frame.

When any modal is active, only the top scene receives keyboard, gestures, and pointer interaction, including when a non-modal HUD is above the modal. Blocked views drop pending events, clear held keys and gestures, and cancel each active pointer drag with its last published sample. A non-interactive display ancestor stops Pixi hit testing. Reparenting under it invalidates Pixi's saved press and hover paths. With no modal, active scenes share keyboard and gesture input, and Pixi routes pointer interaction through ordinary hit testing. The app keyboard and gesture view is suspended during a modal. Explicitly started motion sensors remain active until stopped or disposed.

Keyboard capture requires focus on the canvas. Unmodified arrow keys and Space suppress browser scrolling there, including repeat keydowns. Other keys retain their default browser behavior. Canvas and window blur and document visibility reset held keys without an up event. Editable elements keep their own keyboard input.

Gestures use logical viewport coordinates, including fit scaling and letterboxing. Canvas contacts support tap, long press, four swipe directions, pinch, and spread. Pinch and spread report steps during a two-pointer gesture. The touch state remains active until the last contact ends. Cancellation clears the interrupted contact and latest gesture.

### Object interaction

Declare `readonly pointer = injectPointer()` on an object that owns a Pixi-compatible display. The helper uses the display already transferred to `GameObject` and registers the listeners with the object scope. This keeps interaction alongside signal inputs and injected services while relying on Pixi for hit testing. The adapter uses only structural pointer events and coordinate conversion, so compatible 3D nodes can use the same declaration. Configure `display.hitArea` or `display.cursor` when a control needs them.

`hovered` and `pressed` are read-only signals. `onTap` fires for a primary press released over the object with no movement beyond four logical viewport units. The viewport uses the same units as gestures and stays stable as the object moves or scales. `onDrag` follows each pointer ID from press through move, release, or cancellation, including moves outside the object. Pixora samples both the object-local `x` and `y` and the logical `viewport` point when Pixi delivers the event. A drag handler can use `viewport` directly for an object whose parent aligns with the viewport, or convert it to the parent's space if the parent has a transform. A `VirtualGamepad` composes a `VirtualJoystick` with a configurable set of `VirtualButton` objects for a HUD, with four buttons by default. It exposes normalized axes, angle, magnitude, and held buttons as signals.

### Tweens

Call `tween(signal, stepOrSteps)` during object construction, or pass `this.scope` from a lifecycle method. A tween accepts a number or a plain object with matching numeric fields, including three-axis vectors. Each step samples the signal after its delay, publishes new values, and writes the exact endpoint. A frame can spend its remaining delta on later steps, including zero-duration steps.

Tweens use the owning object's update slot, before `onUpdate`. The update snapshot includes the active objects and their current tweens. A scene still preparing or paused by a modal does not advance its tweens. A tween created after the snapshot starts advancing on the next active tick.

A new tween replaces the existing one on that signal. Explicit cancellation, replacement, disposal, and interpolation or write errors skip pending steps and resolve `finished` to `'cancelled'`. Successful sequences resolve to `'completed'`. Completion callbacks run after their step publishes its end value, and the sequence continues if a callback throws or rejects. Pixora reports these errors using the frame error reporter.

### Assets

Declare a manifest through `createApp({ mount, assets })`. `AssetRegistry` provides typed textures, spritesheets, web fonts, and results declared with `asset<T>(source)` for additional PixiJS loaders. Each app and scene gets its own registry view, and objects in a scene share that scene's view. Load assets or bundles in `onPrepare(signal)` and pass the abort signal through. The app's read-only `status` and `progress` signals describe its latest request and are visible from other scenes.

A successful request holds references until its view is disposed. `get(key)` requires a successful load in that view. A failed or aborted request releases its temporary references. PixiJS can finish an in-flight load after the caller aborts, and Pixora unloads the result once the last reference is gone. Loads for the same resolved URL share a reference count across scenes and apps. Incoming scenes can retain shared assets during preparation, before the outgoing scene releases its references. Scene displays are destroyed before the registry view releases its assets. PixiJS loaders manage resources internal to each asset, such as an atlas image used by a spritesheet.

## Consequences

Games can keep familiar behaviors while managing listeners and jobs through scopes. Tweens and visual bindings share one frame clock. Asset loads can outlive a scene when other owners still hold a reference.
