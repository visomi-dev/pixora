<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/logotype-dark.svg" />
    <img src="assets/brand/logotype.svg" alt="Pixora" width="240" />
  </picture>
</h1>

Pixora is a TypeScript library for building web games with [PixiJS v8](https://pixijs.com/) (8.24.0 or later within v8). The API is built around signals and game objects.

Pixora provides signals, game objects, typed events, device input, scoped assets, signal tweens, layout and UI objects, and a browser app with scene transitions. See the [App and scenes example](libs/core/README.md#app-and-scenes) and the [design documentation](docs/).

Import Pixora and PixiJS names from `pixora` and install `pixi.js` as a peer dependency. [Import example](libs/core/README.md#import-pixijs-and-pixora-together)

Pixora 1.0 is in beta. No breaking API changes are planned before 1.0. The `pixora/3d` and `pixora/sound` entries are experimental and can still change.

The `next` tag installs the latest beta.

```sh
npm install pixora@next pixi.js@^8.24.0
```

See the [Installation guide](https://pixora.visomi.dev/docs/guides/installation/) to use Pixora in your project.

## Play the example

The [Lantern Harbor example](apps/web/lantern-harbor/) is a playable harbor defense game with three waves. [Play it in your browser](https://pixora.visomi.dev/play/).

## Server-backed games

Open the [Shared world demo](https://pixora.visomi.dev/docs/shared-world/) in two browser windows. The [Server-backed games guide](apps/web/docs/guides/server-backed-games.md) shows how a Pixora scene can draw positions from validated snapshots.

## Experimental 3D

Install the optional `@pixi/3d@^0.2.0` peer to use `pixora/3d`. The entry adds signal-driven 3D objects, glTF loading through the asset registry, and 2D labels anchored to 3D points. See the [3D guide](apps/web/docs/guides/optional-3d.md). Try the [Signal Beacon demo](https://pixora.visomi.dev/docs/beacon/).

## Events and input

Use `inject<EventBus<MyEvents>>(EventBus)` for transient messages and `inject(Input)` for keyboard, gestures, and motion. Declare `injectPointer()` on a game object to handle taps and drags. See [events](libs/core/README.md#events) and [input](libs/core/README.md#input).

## Assets and tweens

Declare asset keys and bundles in the app manifest and load them through `inject(AssetRegistry)`. Use `tween` to animate a signal over active scene time. See [assets and tweens](libs/core/README.md#assets-and-tweens).

## Layout and UI

Inject `Layout` in a scene or game object to anchor and stack HUD or menu elements. Compose them with `Panel`, `Button`, and `Label`. See the [layout guide](apps/web/docs/guides/layout.md).

`Button` supports keyboard and screen reader activation. Tab can move between the game and the surrounding page, including while a game modal is open. See the [input guide](apps/web/docs/guides/input-and-events.md#navigate-buttons).

## Development

See [Contributing](apps/web/docs/contributing.md) for checkout setup, local packages, and running the examples.

```sh
pnpm install --frozen-lockfile
pnpm nx run-many -t lint typecheck test build
pnpm nx run-many -t e2e
```

Use `pnpm dev` to start the gateway and the individual app servers. Use `pnpm nx serve web-gateway` to preview the home page, docs, and game together at [127.0.0.1:3000](http://127.0.0.1:3000/). Michael deploys the [gateway](apps/web/gateway/) to Railway.

The Pixora build uses tsdown to write bundled ESM, TypeScript declarations, and source maps to `dist/libs/core/`. See the [development guide](docs/development.md) for the Nx generator commands and Chromium configuration.

## Releases

See the [changelog](libs/core/CHANGELOG.md) and the [manual release procedure](docs/releasing.md).
