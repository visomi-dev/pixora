# ADR 0001 · Reactive core on @preact/signals-core

## Status

Accepted

## Context

Pixora needs observable state, derived values, and cleanup tied to game object lifetimes. The pre-reboot library maintained its own signal implementation.

## Decision

Michael chose `@preact/signals-core`. The reference version is 1.15.0 as of 2026-12-18. Pixora wraps or re-exports `signal`, `computed`, `effect`, `batch`, and `untracked` and preserves their Preact semantics, including `.value` reads and writes.

Add disposable scopes and a ticker-backed queue for Pixora bindings. Effects that drive PixiJS enqueue the latest write for each binding. The app applies those writes after updates and before layout. Disposing a scope unsubscribes its effects and drops its pending writes. General-purpose Preact effects keep their normal timing.

Create scoped effects inside a synchronous `scope.run()` call. Disposal releases children before running cleanups in reverse registration order. `onDestroy()` runs a late cleanup immediately so resources acquired during disposal are released, and its return value unregisters a pending cleanup.

The frame queue coalesces by target and property in first-enqueued order. The latest write owns the pending entry through its scope. Writes queued during a flush wait for the next flush.

## Consequences

Preact owns reactive tracking, batching, and effect semantics. Pixora maintains the ownership and frame integration. The legacy `.get()` and `.set()` signal API is retired.
