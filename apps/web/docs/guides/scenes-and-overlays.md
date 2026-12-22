---
title: Scenes and overlays
description: Open a typed scene and pause it with a modal overlay.
order: 6
---

## Register screens and their payloads

Pass a map of scene keys to payload types to `createApp`. A class scene reads `this.payload` during construction or later. A scene defined with `defineScene<Payload>(setup)` reads `host.payload` and keeps state in closures. Use a class when a scene needs inheritance or public members. Call `goTo` to replace the base scene and close any overlays. Call `push` and `pop` to manage an overlay above the base scene.

### Function definition

```ts include=scenes-functional

```

### Class definition

```ts include=scenes

```

Call `start` with an app created using the same `Screens` map. Call `pause` and `resume` from controls once the game is running. The modal preserves the lower scene on screen while pausing its updates and tweens. The top scene receives keyboard, gesture, and pointer input.

## Prepare before showing a scene

Use `onPrepare(signal)` to load assets or fetch data while the initialized scene is offstage. Pass its abort signal to the load. Pixora awaits the class method and each registration in sequence using that same signal. A failed preparation stops the sequence and disposes the scene. The remaining scene hooks run synchronously. Transitions enter at frame boundaries, and the returned promise resolves after the transition. Use `onEnter` and `onExit` for scene entry and exit work, and `onPause` and `onResume` to respond to a modal changing update eligibility.
