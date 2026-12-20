---
title: Signals
description: Store game state, derive labels, and own reactive effects.
order: 3
---

## Derive a value from game state

Read or write a signal through `.value`. A `computed` tracks the signals read by its callback and exposes a read-only result. Use `batch` when one action makes several writes that should reach effects together.

```ts include=signals

```

The example logs the starting label, then the label after both changes. Disposing the scope stops the effect.

## Give an effect a lifetime

An effect declared in a game object field first runs after `onInit`. For other code, create effects inside a live `scope.run()`. Returning a cleanup from an effect runs it before the next run and on disposal. Use `untracked` when a read should avoid becoming a dependency.

Signals update synchronously. Bound display writes are coalesced and applied later in the frame, before PixiJS renders.
