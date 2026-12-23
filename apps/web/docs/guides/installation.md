---
title: Installation
description: Run the Pixora alpha from a local checkout and build the package.
order: 1
---

Pixora 1.0 is in alpha. Its API can still change, and the alpha is not on npm yet.

## Set up the repository

1. Clone the [Pixora repository](https://github.com/visomi-dev/pixora) and open the checkout.
2. Use Node.js **24.15.0** and pnpm **12.15.0**.
3. Run `pnpm install --frozen-lockfile` from the repository root.
4. Run `pnpm nx serve web-lantern-harbor` and open the URL Vite prints. The game imports Pixora through a workspace alias that points to the library's public entry.

## Build the local package

Run `pnpm nx build core` to produce ESM and declarations in `dist/libs/core/`. For a separate project, pack that directory with `pnpm pack` from inside it, then add the resulting local tarball to your project. Pixora requires PixiJS **8.24.0 or a compatible later v8 release**.

Use the [first game guide](../first-game/) to try the API in the checkout.

## Install from npm after publication

Once the alpha is published to npm, run `pnpm add pixora@next pixi.js@^8.24.0`.
