---
title: First game
description: Mount Pixora, register a scene, and animate a shape with a signal.
order: 2
---

## Set up a small browser entry

In your web project, [install Pixora and PixiJS](../installation/). If you start in an empty directory and use npm, run `npm init -y` before installing the packages.

Create `index.html` with a mount element for the game's canvas. Use `./src/main.js` in the script tag if you write JavaScript.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>First game</title>
    <link rel="icon" href="data:," />
    <style>
      #game {
        width: min(100%, 640px);
        height: 360px;
      }
    </style>
  </head>
  <body>
    <div id="game"></div>
    <script type="module" src="./src/main.ts"></script>
  </body>
</html>
```

Save either sample below as `src/main.ts`. If your build emits a JavaScript file, point the script tag to that output file. See the [Style guide](../style-guide/) when you're ready to split the sample into a browser entry and game modules.

```ts include=first-game forms demo

```

### Use JavaScript

Save either sample as `src/main.js` and set the HTML script source to `./src/main.js`. Remove `<{ play: undefined }>` from the `createApp` call and remove `: number` from the `dt` parameter. If you chose the class sample, also remove `readonly`, both `override` keywords, and both `: void` return types.

## Run the game

Serve the page with the dev server or bundler you already use. It needs to resolve the package imports and compile the entry if you chose TypeScript. Open the served page in your browser. You should see a blue circle move from left to right and wrap around.

### Example with Vite

If you need a dev server, [Vite](https://vite.dev/guide/) can serve either version. Run these commands in the directory with `index.html`:

```sh
npm install -D vite
npx vite
```

Open the local URL Vite prints.

## Follow the frame

The mount has an explicit height so the canvas has room to render. Fit mode keeps the scene's logical size at 320 × 180, centers it in the mount, and clips drawing to the viewport. With the default resize mode, the logical size follows the mount instead.

The scene adds a blue circle at `y = 90`. Each update gets the PixiJS frame delta in milliseconds. The scene advances the position signal, and Pixora applies the bound display write before rendering. Call `app.destroy()` when you remove the game.

The example selects WebGL. With no renderer preference, Pixora tries WebGPU and falls back to WebGL. WebGPU has yet to be verified on real hardware.
