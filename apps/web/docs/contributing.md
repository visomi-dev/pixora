---
title: Contributing
description: Set up the Pixora repository, build a local package, and run the examples.
---

## Set up the repository

Use Node.js **24.15.0** and pnpm **12.15.0** for repository development.

```sh
git clone https://github.com/visomi-dev/pixora.git
cd pixora
pnpm install --frozen-lockfile
```

See the [repository development guide](https://github.com/visomi-dev/pixora/blob/main/docs/development.md) for workspace checks and local services.

## Build a local tarball

From the repository root, build Pixora and pack the output:

```sh
pnpm nx build core
cd dist/libs/core
pnpm pack
```

The build writes ES modules, TypeScript declarations, and source maps to `dist/libs/core/`. In your web project, replace the example path below with the absolute path to the `.tgz` file that `pnpm pack` prints.

```sh
npm install /path/to/package.tgz pixi.js@^8.24.0
```

Then follow [First game](../guides/first-game/). Rebuild and pack again when you need a tarball with new changes.

## Run the examples

Run these commands from the repository root.

### Lantern Harbor

Use `pnpm nx serve web-lantern-harbor` and open `/play/` on the URL Vite prints.

### Signal Beacon

Use `pnpm nx serve web-docs` and open `/docs/beacon/` on the URL Astro prints.

### Shared world

Use `pnpm dev` and open <http://127.0.0.1:3000/docs/shared-world/> in two windows. The [demo client](https://github.com/visomi-dev/pixora/blob/main/apps/web/docs/samples/shared-world.ts) connects to Socket.IO at the gateway's same-origin `/socket.io/` path. The server applies at most one move per player every 100 ms, clamps positions to the world bounds, and sends snapshots.

Rooms run in memory. To publish snapshots and enqueue room summaries, configure `REALTIME_REDIS_URL` on the gateway. The worker uses `REDIS_URL` to process the summaries. See [local Redis setup](https://github.com/visomi-dev/pixora/blob/main/docs/development.md#redis) for how `pnpm dev` configures Redis.
