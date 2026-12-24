---
title: Signals
description: Store game state, derive labels, and own reactive effects.
order: 3
---

## Derive a value from game state

Read or write a signal through `.value`. A `computed` tracks the signals read by its callback and exposes a read-only result. Use `batch` when one action makes several writes that should reach effects together.

```ts include=signals demo

```

The example logs the starting label, then the label after both changes. Disposing the scope stops the effect.

## Give an effect a lifetime

An effect declared in a game object field first runs after `onInit`. For other code, create effects inside a live `scope.run()`. Returning a cleanup from an effect runs it before the next run and on disposal. Use `untracked` when a read should avoid becoming a dependency.

Signals update synchronously. Bound display writes are coalesced and applied later in the frame, before PixiJS renders.

## Draw only when needed

Pixora keeps the ticker running for input, updates, and layout. By default it skips drawing unchanged frames. Changes to bound inputs and `GraphicsObject` draws are picked up automatically. A scene with active `onUpdate` hooks or tweens draws every tick, including during tween delays.

Prefer bound inputs for changes from timers, promises, and DOM or PixiJS events. If you change a PixiJS object directly outside an update or tween, call `app.requestRender()` after the change. Repeated calls share a draw.

Pixora schedules a follow-up draw when PixiJS finishes generating an `HTMLText` texture. If you set `HTMLText.text` directly, request a draw to start the update.

```ts include=request-render

```

Use `createApp({ mount, render: 'always' })` to draw every visible tick, for example when a shared-ticker `AnimatedSprite` or a video or canvas texture changes independently of Pixora.
