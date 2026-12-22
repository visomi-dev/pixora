---
title: First game
description: Mount Pixora, register a scene, and animate a shape with a signal.
order: 2
---

## Set up a small browser entry

From the [installed checkout](../installation/), create `apps/web/lantern-harbor/first-game.html` with `<!doctype html><script type="module" src="/src/first-game.ts"></script>`. Save either TypeScript example below as `apps/web/lantern-harbor/src/first-game.ts`. Run `pnpm nx serve web-lantern-harbor` and open `/first-game.html` on the printed local URL.

### Function definition

```ts include=first-game-functional

```

### Class definition

```ts include=first-game

```

## Follow the frame

The mount has an explicit height so the canvas has room to render. Fit mode keeps the scene's logical size at 320 × 180, centers it in the mount, and clips drawing to the viewport. With the default resize mode, the logical size follows the mount instead.

The scene adds a blue circle at `y = 90`. Each update gets the PixiJS frame delta in milliseconds. The scene advances the position signal, and Pixora applies the bound display write before rendering. Call `app.destroy()` when you remove the game.

The example selects WebGL. With no renderer preference, Pixora tries WebGPU and falls back to WebGL. WebGPU has yet to be verified on real hardware.
