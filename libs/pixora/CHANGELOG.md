## 1.0.0-alpha.0

This release is a rewrite with an API incompatible with Pixora 0.7. Games define game objects and use signals for reactive state and inputs. See [Migrating from 0.7](https://github.com/visomi-dev/pixora/blob/main/libs/pixora/README.md#migrating-from-07).

### Features

- Add the [reactive core](https://github.com/visomi-dev/pixora/commit/9c84837).
- Add [game objects with signal inputs and dependency injection](https://github.com/visomi-dev/pixora/commit/cf5a43f).
- Add [the app, viewport, and scene stack](https://github.com/visomi-dev/pixora/commit/c5d4473).
- Add [typed events and device input](https://github.com/visomi-dev/pixora/commit/fd54c4a).
- Add [scoped assets and tweens](https://github.com/visomi-dev/pixora/commit/8bdbc41).
- Add the experimental `pixora/3d` entry for signal-bound 3D objects, glTF assets, and projected 2D HUDs. The optional peer is `@pixi/3d@^0.2.0`.
- Raise the minimum supported PixiJS version to `^8.24.0`.
