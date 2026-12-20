# Pixora

Pixora is a TypeScript library for building web games with [PixiJS v8](https://pixijs.com/) (8.24.0 or later within v8). The 1.0 alpha API is built around signals and game objects.

Pixora provides signals, game objects, typed events, device input, scoped assets, signal tweens, layout and UI objects, and a browser app with scene transitions. See the [App and scenes example](libs/pixora/README.md#app-and-scenes) and the [design documentation](docs/).

See the [documentation site setup](apps/docs/) for the guides, API reference, and browser demo.

## Play the example

The [example shooter](apps/example-shooter/) is a playable harbor defense game with three waves. Run `pnpm nx serve example-shooter` to try it locally.

## Experimental 3D

Install the optional `@pixi/3d@^0.2.0` peer to use `pixora/3d`. The entry adds signal-driven 3D objects, glTF loading through the asset registry, and 2D labels anchored to 3D points. See the [3D guide](apps/docs/guides/optional-3d.md) and [Signal Beacon demo](https://visomi-dev.github.io/pixora/beacon/).

## Events and input

Use `inject<EventBus<MyEvents>>(EventBus)` for transient messages and `inject(Input)` for keyboard, gestures, and motion. Declare `injectPointer()` on a game object to handle taps and drags. See [events](libs/pixora/README.md#events) and [input](libs/pixora/README.md#input).

## Assets and tweens

Declare asset keys and bundles in the app manifest and load them through `inject(AssetRegistry)`. Use `tween` to animate a signal over active scene time. See [assets and tweens](libs/pixora/README.md#assets-and-tweens).

## Layout and UI

Inject `Layout` in a scene or game object to anchor and stack HUD or menu elements. Compose them with `Panel`, `Button`, and `Label`. See the [layout guide](apps/docs/guides/layout.md).

## Development

Requirements are Node.js 24.15.0 and pnpm 12.15.0.

```sh
pnpm install --frozen-lockfile
pnpm nx run-many -t lint typecheck test build
```

The Pixora build uses tsdown to write bundled ESM, TypeScript declarations, and source maps to `dist/libs/pixora/`. Earlier design documents are available in the [legacy archive](docs/legacy/).

## Releases

The 1.0 alphas use the npm dist-tag `next`. See the [changelog](libs/pixora/CHANGELOG.md), the [migration note](libs/pixora/README.md#migrating-from-07), and the [manual release procedure](docs/releasing.md).
