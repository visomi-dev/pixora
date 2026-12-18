# ADR 0002 · Game objects instead of components

## Status

Proposed

## Context

Games need explicit control over display objects, child lifetimes, and per-frame behavior. The old library expressed some of that work through declarative nodes, a host registry, reconciliation, and islands.

## Decision

A game object wraps a PixiJS `Container` or a subclass such as `Sprite`. The optional 3D entry uses the same ownership and binding model with `Container3D`. An object owns its wrapped display object, child objects, and a disposal scope. It may define `update(dt)`, where `dt` is milliseconds. Games add and remove children explicitly.

| Binding option                   | Trade-off                                                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `obj.bind('x', x)`               | Makes reactive ownership and rebinding visible. Adds a line when constructing an object.                           |
| `new GameObject(display, { x })` | Keeps initialization in one place. Broadens constructor props and needs rules for prop changes after construction. |

Start with typed `bind(property, valueOrSignal)` for supported properties. A plain value queues a one-time write. A signal queues the current value and subsequent changes. Rebinding a property ends its previous binding and discards that binding's pending write. Update the source signal or end the binding before taking direct control of a bound property.

## Consequences

Games manage their object trees directly. UI can compose the same objects used for gameplay. The binding surface grows property by property as games need it.
