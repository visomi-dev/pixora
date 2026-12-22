# Pixora realtime

The gateway imports `attachRealtimeServer(server, options)` from `dist/apps/web/realtime/app.js` and serves Socket.IO at `/socket.io/` on the same listener as the web apps. The returned runtime's `close()` drains that listener and releases the realtime resources. For standalone development and testing, `pnpm nx serve web-realtime` starts the same runtime on loopback port 3001 with `GET /healthz`.

Each room runs on one realtime instance. The server validates all version 1 events, accepts up to 30 packets per connection per one-second window, and applies the latest sequenced directional input once every 100 ms. A match supports 32 participants and closes when its last player leaves or disconnects.

With `REALTIME_REDIS_URL` set on the gateway or `REDIS_URL` set on the standalone entry, realtime also publishes the versioned snapshots on the `pixora:world:v1:snapshot` channel and adds a BullMQ match-summary job when the room closes. Live Socket.IO delivery stays local so gameplay can continue during broker outages. The Redis feed can be consumed by another service using the shared snapshot schema.

Run `pnpm nx test web-realtime` for room and in-process Socket.IO coverage. The [development guide](../../../docs/development.md#redis) covers the Compose-backed Redis test.
