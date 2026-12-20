---
title: Installation
description: Install the Pixora alpha or run it from a local checkout.
order: 1
---

## Install the alpha

Once the 1.0 alpha is published, run `pnpm add pixora@next pixi.js@^8.23.0` to install it with PixiJS **8.23.0 or a compatible later v8 release**.

## Migrating from 0.7

These docs cover Pixora's unreleased rewrite. It will ship as `1.0.0-alpha.0` under the `next` dist-tag (VIS-257). The current npm release, **0.7.0**, uses the previous, incompatible API.

1. Clone the [Pixora repository](https://github.com/visomi-dev/pixora) and open the checkout.
2. Use Node.js **24.15.0** and pnpm **12.15.0**.
3. Run `pnpm install --frozen-lockfile` from the repository root.
4. Run `pnpm nx serve example-shooter` and open the URL Vite prints. The game imports Pixora through a workspace alias that points to the library's public entry.

## Build the local package

Run `pnpm nx build pixora` to produce ESM and declarations in `dist/libs/pixora/`. For a separate project, pack that directory with `pnpm pack` from inside it, then add the resulting local tarball to your project. Pixora requires PixiJS **8.23.0 or a compatible later v8 release**.

Use the [first game guide](../first-game/) to try the API in the checkout.
