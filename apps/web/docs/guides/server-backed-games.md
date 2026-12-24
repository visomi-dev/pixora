---
title: Server-backed games
description: Send player input to an authoritative server and draw a shared world from snapshots.
order: 11
---

## Send input and render snapshots

Use your game's client and server to exchange input and state. Send actions such as a movement direction to the server. The server validates the actions, updates the game state, and sends snapshots of the resulting state to clients.

Validate received snapshots in your client before applying them. Update Pixora signals with the positions from each snapshot. For multiple players, keep a marker per player ID and destroy the marker when that player leaves the snapshot.

## Subscribe for the life of a scene

This scene draws one player. Supply a `subscribe` function that takes a listener for validated positions and returns a function that unsubscribes it. Register the scene returned by `createPlayerScene(subscribe)` with your app. The scene registers cleanup with its scope so the subscription ends when the scene is destroyed.

```ts include=server-backed-games

```

## Try the demo

Open the [Shared world demo](../../shared-world/) in two windows and join the same room. Focus the game and use the arrow keys. The gold marker is yours and the teal markers belong to other players. See [Contributing](../../contributing/#shared-world) for the demo source and local setup.
