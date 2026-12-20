# Pixora

Pixora is a TypeScript library for building web games with [PixiJS v8](https://pixijs.com/) (8.23.0 or later within v8). The API is being rebuilt around signals and game objects.

Pixora provides signals, game objects, a browser app, and scene transitions. See the [App and scenes example](libs/pixora/README.md#app-and-scenes) and the [design documentation](docs/).

## Development

Requirements are Node.js 24.15.0 and pnpm 12.15.0.

```sh
pnpm install --frozen-lockfile
pnpm nx run-many -t lint typecheck test build
```

The build writes the ESM package and TypeScript declarations to `dist/libs/pixora/`. Earlier design documents are available in the [legacy archive](docs/legacy/).
