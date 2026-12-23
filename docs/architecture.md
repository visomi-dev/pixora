# Pixora architecture

PixiJS owns rendering, GPU resources, the display tree, and hit testing. Pixora structures game state, object ownership, scenes, and the order of work on the PixiJS ticker. Game code composes Pixora objects and can use the underlying PixiJS display objects directly. This is the VIS-248 target architecture. Decision status is tracked in the [ADR index](architecture/adr/).

## Workspace layout

Apps live in `apps/<platform>/<name>` with Nx project names `<platform>-<name>`. The site, docs, Lantern Harbor, gateway, and realtime service use the `web` platform. Queue workers use the `jobs` platform. The `jobs-worker` project lives in `apps/jobs/worker`. Future Electron apps can use `desktop`. Libraries live in `libs/<name>` or `libs/<scope>/<name>`. The Pixora package lives in `libs/core` as one Nx project.

The workspace uses native Nx web, Node, JavaScript library, and Playwright scaffolds. Vite, Rolldown, Vitest, ESLint, TypeScript, and Playwright plugins infer targets from their configuration files. The Astro site and docs use explicit build and serve commands and run `astro check` as part of `typecheck`. Core uses a tsdown build and publishes from its build output. Each web app has a sibling Playwright project. See the [generator commands](development.md#project-generators).

pnpm connects the app and test packages to Pixora through `workspace:*` dependencies. The root TypeScript solution references each project, and `@nx/js/typescript` uses the Nx project graph to keep cross-project references in sync via `pnpm nx sync`. TypeScript, Vite, Vitest, and Astro use the `@pixora/source` condition to resolve `pixora`, `pixora/3d`, and `pixora/sound` to their TypeScript entry points. tsdown removes the workspace condition from the published manifest, which exports the built JavaScript and declarations.

## Module dependencies

Each row lists direct dependencies. The app wires the modules together. The ticker supplies the clock to tweens.

| Module                    | Responsibility                                                                     | Allowed dependencies                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Reactive core             | Signals, disposal scopes, and the queue for frame-bound writes                     | `@preact/signals-core`                                                                   |
| Dependency injection      | Provider registration, injector hierarchy, and synchronous construction context    | Reactive core, `injection-js`                                                            |
| Objects                   | Display ownership, signal inputs, child composition, bindings, and lifecycle hooks | Reactive core, dependency injection, `pixi.js`                                           |
| Input and events          | Device state, pointer bindings, and typed event dispatch                           | Reactive core, dependency injection, object construction, browser APIs, `pixi.js`        |
| Assets                    | Typed manifests, scoped references, and status signals                             | Reactive core, dependency injection, PixiJS Assets                                       |
| Tweens                    | Ticker-driven interpolation and sequences                                          | Reactive core                                                                            |
| Layout and UI             | Layout roots and slots, adapters, and 2D UI objects                                | Reactive core, objects, `pixi.js`, selected layout engine packages inside their adapters |
| App, viewport, and scenes | Renderer, logical viewport, ticker phases, scene transitions, and overlays         | All preceding modules, `pixi.js`                                                         |
| `pixora/3d`               | Experimental wrappers for 3D views and objects                                     | Reactive core, objects, app integration hooks, `pixi.js`, `@pixi/3d`                     |
| `pixora/sound`            | Experimental object-owned audio playback and app mixing                            | Reactive core, scene lifecycle, `@pixi/sound`                                            |

The [experimental 3D entry](architecture/adr/0005-optional-3d.md) adds a 2D `View3D` whose 3D root hosts its game object children. The two entries share object construction, signal bindings, and scopes through a common ESM chunk. The core runtime and declaration graphs are independent of the optional `@pixi/3d` peer.

The [experimental sound entry](architecture/adr/0011-optional-sound.md) uses the existing asset registry and scene lifecycle. Its `@pixi/sound` peer sits outside the core runtime and declaration graphs.

## Ownership and disposal

The app owns the renderer, ticker, app injector, and scene stack. The app injector provides `AppTicker`, `Viewport`, `SceneManager`, `Input`, `EventBus`, `AssetRegistry`, and `Layout`. Each scene entry has a child injector with its own lazy input and asset views. It inherits the app event bus by default. Pixora constructs scene classes and their objects inside an injection context that can resolve scene and app providers. See [ADR 0007](architecture/adr/0007-dependency-injection.md).

Each game object owns its display object, children, and disposal scope. Its declared inputs and state signals drive display bindings. Put bindings, listeners, subscriptions, and tweens in the scope that matches their lifetime. See [ADR 0002](architecture/adr/0002-game-objects.md).

On scene exit, stop updates and call `onExit`. Dispose the objects, then the scene service scope and references to the scene injector. App services are disposed after all scenes. Scope disposal is idempotent and cancels queued writes. Pass the scene preparation signal to asset loads. A registry view holds its successfully loaded assets until the scene or app service scope is disposed. The shared cache tracks references by PixiJS's resolved loader URL across all Pixora apps. A new load waits for any unload of that URL to finish. Upon scene replacement, the incoming scene acquires its references during preparation, while the outgoing scene still owns its references.

## Frame order

At the start of each tick, apply any pending viewport size or resolution and advance the oldest scene transition. A transition requested during a frame can start on the next tick. An asynchronously prepared scene enters only at a frame boundary. Resize updates the renderer and dedicated scene container without recreating scenes.
The app runs input, update, binding flush, layout, 3D projection bindings, and render in that order.

1. **Input.** Publish queued device and pointer events in capture order. Drop records from views that lost routing during the scene transition. A down and up in the same frame both reach subscribers, and updates read the final held state.
2. **Update.** Run active objects in parent-first snapshot order using PixiJS `deltaMS`, capped and speed-scaled. In each update slot, advance the object's snapshotted tweens before calling `onUpdate`. A modal pauses both for scenes below it. Report thrown updates to the console and continue the frame.
3. **Binding flush.** Coalesce and apply queued PixiJS property writes. Signal state itself updates synchronously under Preact's batching rules.
4. **Layout.** Run one measure, compute, and apply phase for dirty layout roots. Content or viewport changes before this phase can affect the same frame. Invalidations raised during layout wait for the next frame.
5. **3D projection bindings.** Convert points with the current 3D node, camera, and 2D view transforms. Translate the projected coordinates into each HUD object’s display parent space after layout has placed its slots. Changes to the HUD position or visibility request a draw in the current frame.
6. **Render.** On visible frames with a pending draw, clear the request and let PixiJS render the stage. A render failure restores the request. Requests received during a draw carry over to the next tick. Hidden canvases retain pending draws. In `always` mode, draw on every visible tick.

The ticker keeps running in both modes. In on-demand mode, the app starts with a draw pending. Viewport and renderer changes, scene and object changes, successful display writes, graphics effects, layout, fonts, visibility and renderer recovery can each request a draw. The existing active update snapshot requests draws for hooks and tweens. Use `app.requestRender()` after direct PixiJS changes outside updates and tweens. See [ADR 0010](architecture/adr/0010-on-demand-rendering.md).

With a modal in the stack, the top scene receives keyboard, gestures, and Pixora pointer events. The app suspends its own keyboard and gesture view and blocks Pixi hit testing and saved pointer targets in other scenes. Without a modal, scene views share keyboard and gesture input, and Pixi hit-tests in display order. See [ADR 0006](architecture/adr/0006-events-input-assets.md).

A scene or game object can create a layout root through the injected `Layout` service. The anchor and stack adapter receives a snapshot and a measurement callback. The shared bridge applies the resulting rectangles to slot wrappers and keeps authored transforms on the object displays. The [Lantern Harbor example](../apps/web/lantern-harbor/) uses viewport roots for the HUD, pause overlay, and menus and keeps the playfield in game coordinates. See [ADR 0004](architecture/adr/0004-layout-wrapper.md).

## Web deployment

One Express gateway serves the Nx web builds at [pixora.visomi.dev](https://pixora.visomi.dev/). It serves the site’s `client/` assets and mounts the Astro Node middleware from `server/entry.mjs` at the root. `SITE_APP_PATH` can override the site build directory. Docs and Lantern Harbor use static mounts that take precedence over the site. Missing routes use the mounted application's 404 page.

| URL path            | Nx project           | Build output                    |
| ------------------- | -------------------- | ------------------------------- |
| `/`, `/en/`, `/es/` | `web-site`           | `dist/apps/web/site/`           |
| `/docs/`            | `web-docs`           | `dist/apps/web/docs/`           |
| `/play/`            | `web-lantern-harbor` | `dist/apps/web/lantern-harbor/` |
| `/socket.io/`       | `web-realtime`       | `dist/apps/web/realtime/app.js` |

`/` responds with a 302 to `/en/`. The URL selects the site's language, and the language links preserve the page path. `/docs` and `/play` redirect to their trailing-slash URLs. The gateway also exposes `/healthz` for Railway. Its Content Security Policy uses same-origin scripts and styles. Astro emits external site stylesheets, and PixiJS uses its CSP-compatible renderer support in the demos. Astro and Vite fingerprinted assets are immutable, while HTML and the plain-text agent indexes revalidate.

The docs build includes a relative-base copy of Lantern Harbor so the standalone docs preview still supports embedded gameplay. The gateway's dedicated `/play/` build uses the `/play/` base. Set `LANTERN_HARBOR_BASE_PATH` to change the standalone base and `DOCS_BASE_PATH` to change the docs base. The embedded build always uses a relative base and keeps its own Nx output.

The [root Dockerfile](../Dockerfile) selects one service with `APP_NAME` and installs production dependencies from the workspace lockfile. The gateway image includes the site's server and client output, the static docs and game builds, the realtime module, and their runtime dependencies. Railway maps the public domain to the gateway on port 8080. The gateway and worker can share a private Redis service. See the [Railway deployment notes](../.railway/README.md).

## Server-backed games

The browser opens Socket.IO at the gateway's same-origin `/socket.io/` path. The gateway loads `../realtime/app.js` at startup and attaches Socket.IO to its HTTP server to handle polling and WebSocket upgrades. On shutdown, it closes the Socket.IO clients, drains HTTP requests, and waits for pending match-summary jobs to be enqueued before closing Redis. The CSP's `connect-src 'self'` permits the same-origin connection. See [Contributing](../apps/web/docs/contributing.md#shared-world) for the demo client and how to run it locally.

`@pixora/shared-protocol` owns the versioned Zod schemas. Clients send input intent and render validated snapshots. Realtime owns movement and room membership, applies at most one sequenced move per active player on each 100 ms tick, and sends the resulting snapshot. Players have connection-scoped IDs. The last departure closes the match. The room retains each participant's latest state for the summary, up to 32 participants per match.

With `REALTIME_REDIS_URL` set on the gateway, realtime publishes snapshots to a versioned Redis Pub/Sub channel and enqueues the final match record in BullMQ. The worker validates the job and computes a leaderboard by distance travelled. Results are retained on completed jobs within a bounded history. Socket.IO rooms and the simulation live in the gateway process with or without Redis.

Room placement and authority across instances, reconnect identity, and durable leaderboard storage remain open. Job submission during a Redis outage is best effort. Choose persistence and recovery semantics before using this flow for durable game state.

### Observability

The private `@pixora/shared-observability` workspace library owns the OpenTelemetry tracer and async context shared by the Node apps. The gateway records an HTTP span with the method, route template or mounted app, and response status. It also records Socket.IO connection and room join spans. The worker records a span for each match-summary processing attempt. The gateway's pino request logs carry the trace and span IDs.

Span attributes use fixed route templates and operation names. Requests start with a locally generated trace ID. Headers, query strings, room IDs, job data, and exception messages stay out of spans. Astro's site logger writes fixed warning and failure events.

Setting `OTEL_EXPORTER_OTLP_ENDPOINT` enables batched OTLP HTTP/protobuf trace export. Gateway and worker flush their providers after draining during graceful shutdown. Railway sends both services' traces to private Jaeger with authenticated ingestion and 48-hour storage on a Badger volume. See [the Railway setup](../.railway/README.md) and [local tracing](development.md#tracing-with-jaeger).

The browser builds emit hidden source maps beside their generated assets. The gateway returns 404 for source map paths, including encoded extensions. Node build output retains source maps for server diagnostics.
