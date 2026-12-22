---
title: Assets and tweens
description: Prepare a scene's textures and animate an object after entry.
order: 8
---

## Load assets before entry

Declare keys and bundles in a manifest. Put the image at a URL your game serves, pass the manifest as `assets` to `createApp`, then register the scene below. Use `load` or `loadBundle` with the preparation signal before reading a result with `get`.

### Function definition

```ts include=assets-and-tweens-functional

```

### Class definition

```ts include=assets-and-tweens

```

The scene's registry holds the loaded texture until scene disposal. Pixora shares references for the same resolved URL. For a resource needed across scenes, use the app's registry through `app.injector`. Texture, spritesheet, and font keys have typed results. Use `asset<T>(source)` under the manifest's `assets` for other installed PixiJS loaders.

## Animate in active frame time

Call `tween` with a writable signal and one or more steps. Values can be numbers or plain objects with matching numeric fields. Use milliseconds for each step's duration and optional delay. Pass the object's scope in hooks.

The tween advances before the owning object's update and pauses along with its scene. Start it in `onEnter` when animating entry. A preparing scene has no active ticks, so waiting for its own tween in `onPrepare` would hold the transition open. Read the tween's `finished` promise for `'completed'` or `'cancelled'`. Replacing a tween on the same signal cancels the earlier tween.
