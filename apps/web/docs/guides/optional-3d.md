---
title: Experimental 3D
description: Load a glTF model, bind its rotation, and anchor a 2D label to it.
order: 11
---

Install `@pixi/3d@^0.2.0` with `pixi.js@^8.24.0`. Import `pixora/3d` before creating your app so PixiJS can register its 3D renderers, asset loaders, and pointer support. The app tries WebGPU followed by WebGL2 unless you select a backend. The integration is experimental until PixiJS 3D reaches 1.0 and Pixora reviews the API.

[Run the Signal Beacon demo](../../beacon/). The sample takes a mount element, a served glTF URL, and a status callback. Its model is a small original glTF with embedded geometry.

```ts include=optional-3d demo

```

The sample can register a class or a function scene. It uses `defineObject(Model3DObject, setup)` to add scoped picking behavior to the 3D model while keeping its inherited inputs and typed display.

## Build the 3D scene

`View3D` sits in the 2D display tree. Its `display.root` holds the separate 3D tree. Add `Container3DObject` to group nodes. `Mesh3DObject` takes PixiJS 3D mesh options and shares caller-owned geometry and material. `Model3DObject` uses a glTF source retained by the asset registry and instantiates a fresh model during initialization. Mesh options and the glTF source are read when the object initializes.

Bind `position` in metres, `rotation` as Euler angles in radians, and `scale` as a number or per-axis vector. Select a `Camera3DObject` with `view.useCamera(camera)` after adding it to the view. Its projection inputs include `mode`, `fov` in degrees, `zoom`, `near`, `far`, and `orthographicSize`. The default far plane is 1000 metres. Dispose the game objects or exit the scene to release the view and its nodes. Shared glTF resources stay alive as long as a registry view retains the source.

Bound inputs, camera selection, and changes to projected HUD positions trigger draws in the default on-demand mode. The glTF loader waits for model textures before returning the source. Model clips start when you play them or enable autoplay in PixiJS 3D. Playing clips can advance on PixiJS's shared ticker. For those clips or independently changing material textures, request a draw after each change or use `render: 'always'`. You can also advance a model's player yourself in an active `onUpdate` hook with its `autoUpdate` disabled.

## Place a HUD and route pointer input

`view.anchor(label, worldPoint)` runs after updates, tweens, queued display bindings, and layout. It uses `worldToScreen` and converts the result to the label parent's coordinates, so resizing, fit scaling, and layout placement take effect in the same render. Use a node's `toGlobal` to turn an offset in node-local coordinates into a world point. Anchoring manages the label's position and visibility, including hiding it behind a perspective camera. Place anchored objects as overlays with independent positions. The binding ends when the view or label is disposed, or when you call the returned cleanup function.

The view captures pointer input over its full rectangle by default. Add interactive HUD objects after the view so PixiJS hits them first. Within the view, set `eventMode = 'static'` on a native 3D node with a hit volume and subscribe to its 3D pointer events. The sample enables picking for the model's meshes and listens for bubbling events on the model. Own listener cleanup in the object's scope. The native events arrive during PixiJS dispatch and carry 3D hit information for use within the handler.

For TypeScript 6 and later, projects that need the complete WebGPU types can use `@types/web` in place of the built-in `dom` lib. See the [PixiJS 3D TypeScript setup](https://www.npmjs.com/package/@pixi/3d/v/0.2.0#typescript).
