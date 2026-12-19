# ADR 0006 · Events, input, and assets carried over

## Status

Proposed

## Context

The legacy library shipped device input, typed events, tweens, keyed assets, and viewport tracking. Games still need those features with the new state and ownership model.

## Decision

Port the behavior of these modules and adapt their APIs to object and scene scopes. Provide input, the event bus, assets, the viewport, and the ticker through the app injector. Game objects resolve them through their scene injector and register their own cleanup in their object scopes. See [ADR 0007](0007-dependency-injection.md).

| Legacy module   | Target behavior                                                                                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Event bus       | Keep typed event names and payloads for transient messages. Subscriptions return cleanup for the owning scope.                                                        |
| Keyboard        | Expose held keys as read-only signals and key transitions as scoped events. Reset held state on blur.                                                                 |
| Touch gestures  | Expose live gesture state as signals and completed gestures as scoped events. Reset on cancellation.                                                                  |
| Virtual gamepad | Expose buttons and axes as read-only signals. Scope the controls and their pointer listeners.                                                                         |
| Device motion   | Expose readings and permission state as read-only signals. Start after any required permission and release listeners on disposal.                                     |
| Tween           | Port numeric interpolation and easing. Advance on the app ticker during update. Cancel on scope disposal.                                                             |
| Asset registry  | Keep typed key and bundle lookup over PixiJS Assets. Expose loading state as signals. Release scoped references on exit and let the registry manage shared resources. |
| Viewport        | Expose logical dimensions and resize state as read-only signals. The app owns resize listeners and supplies bounds to layout.                                         |

Input services collect device events and publish them in the input phase. A scene subscribes for its lifetime. The app controls routing when an overlay takes focus.

## Consequences

Games can keep familiar behaviors while managing listeners and jobs through scopes. Tweens and visual bindings share one frame clock. Asset loads can outlive a scene when other owners still hold a reference.
