---
title: Server-backed games
description: Send player input to an authoritative server and draw a shared world from snapshots.
order: 11
---

## Open a shared world

Run `pnpm dev` and open [Shared world](../../shared-world/) through the gateway at `http://127.0.0.1:3000/docs/shared-world/`. Join the same room from two windows and use the arrow keys. The gold marker is yours and teal markers belong to other players. The example runs in memory. Set `REALTIME_REDIS_URL` on the gateway to publish snapshots and enqueue room summaries. Set `REDIS_URL` on the worker to process them.

## Send input and render snapshots

The Socket.IO client uses the gateway's same-origin `/socket.io/` route. The client sends a direction and a sequence number. Realtime applies at most one move per player every 100 ms, clamps it to the world, and sends the authoritative player positions. The scene validates each snapshot before applying it to Pixora signals. Destroying the scene disconnects the client and removes its input listener.

The scene can register the class or function version. Both use the same scoped connection and input handling.

```ts include=shared-world

```

Call `startSharedWorld(mount, playerList, 'plaza')` with a sized canvas container and a list element. Give the container keyboard focus and call `app.destroy()` when leaving the page.
