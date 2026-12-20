---
title: Installation
description: Install the Pixora alpha or run it from a local checkout.
order: 1
---

## Install the alpha

Once the 1.0 alpha is published, run `pnpm add pixora@next pixi.js@^8.23.0` to install it with PixiJS **8.23.0 or a compatible later v8 release**.

## Migrating from 0.7

There is no automatic migration path from 0.7. Replace declarative components with [game object classes](../objects/) composed in [scenes](../scenes-and-overlays/). Move mutable and derived state to [signals](../signals/) and pass reactive values to objects through signal inputs. The [first game guide](../first-game/) shows how these pieces fit together.

## Set up the repository

1. Clone the [Pixora repository](https://github.com/visomi-dev/pixora) and open the checkout.
2. Use Node.js **24.15.0** and pnpm **12.15.0**.
3. Run `pnpm install --frozen-lockfile` from the repository root.
4. Run `pnpm nx serve example-shooter` and open the URL Vite prints. The game imports Pixora through a workspace alias that points to the library's public entry.

## Build the local package

Run `pnpm nx build pixora` to produce ESM and declarations in `dist/libs/pixora/`. For a separate project, pack that directory with `pnpm pack` from inside it, then add the resulting local tarball to your project. Pixora requires PixiJS **8.23.0 or a compatible later v8 release**.

Use the [first game guide](../first-game/) to try the API in the checkout.
