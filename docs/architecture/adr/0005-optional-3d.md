# ADR 0005 · Optional 3D through @pixi/3d

## Status

Accepted · Implemented (experimental)

## Context

The official `@pixi/3d` package is in beta. Version 0.2.0 requires `pixi.js` `^8.24.0` and supports WebGPU and WebGL2. The API may change before 1.0. [PixiJS 3D package](https://www.npmjs.com/package/@pixi/3d/v/0.2.0)

## Decision

Implement the experimental `pixora/3d` entry now against the beta. Keep the entry experimental until `@pixi/3d` reaches 1.0 and Pixora reviews the integration. Make `@pixi/3d` an optional peer dependency. The core entry and its declarations must build and work without it. Prefer WebGPU and fall back to WebGL2 through the app's renderer selection.

`pixora/3d` exports Pixora's 3D integration. Import upstream 3D symbols directly from `@pixi/3d`. See [ADR 0009](0009-pixi-reexports.md) for the PixiJS re-export policy.

A `View3D` is a 2D display object on the PixiJS stage. It has its own camera and 3D scene rooted at `view3d.root`. Wrap `Container3D` with the same game object ownership, binding, and update model. Keep 2D display objects in the 2D tree and 3D nodes in the view's 3D tree. Use `ContainerTexture` to draw 2D content on a 3D surface. Use `View3D.worldToScreen` to anchor a stage HUD element over a 3D point.

3D nodes support pointer events. The view intercepts pointer events across its entire rectangle by default. Stage HUDs go above the view in draw order. Test input routing where the layers overlap.

## Consequences

Use upstream glTF loading through PixiJS Assets and upstream PBR materials, lights, shadows, skinning, particles, and post-processing. Leave physics out of Pixora. Use metres for 3D world units. The default camera far plane is 1000 metres. With TypeScript 6 and later, use `@types/web` in place of the built-in `dom` lib for complete WebGPU types. [PixiJS 3D package](https://www.npmjs.com/package/@pixi/3d/v/0.2.0)
