# Pixora in Odin

This unpublished experiment ports Pixora's reactive primitives and drawing layer to one Odin package. It lives alongside the TypeScript library and runs with Odin `dev-2026-12a`.

| TypeScript                            | Odin                                                      |
| ------------------------------------- | --------------------------------------------------------- |
| `new Scope()`, `scope.createChild()`  | `scope_create()`, `create_child(scope)`                   |
| `scope.disposed`, `scope.dispose()`   | `disposed(scope)`, `dispose(scope)`                       |
| `scope.onDestroy(fn)`, unregister     | `on_destroy(scope, data, fn)`, `unregister(registration)` |
| `signal(value)`, `computed(fn)`       | `signal(scope, value)`, `computed(scope, data, fn)`       |
| `.value`, `.peek()`, `.value = value` | `get(handle)`, `peek(handle)`, `set(signal, value)`       |
| scoped `effect(fn)`, returned stop    | `effect(scope, data, fn)`, `stop(handle)`                 |
| returned effect cleanup               | `on_cleanup(data, fn)` during the effect body             |
| `batch(fn)`, `untracked(fn)`          | `if px.batch() { ... }`, `if px.untracked() { ... }`      |

An effect runs immediately. Each callback takes a pointer to caller-owned data. Keep that data alive while the callback can run. Signals and computeds copy comparable values and borrow any memory those values reference. Reads and writes use handles on the thread that created them. The allocator used by the first root scope must stay valid until all scopes on that thread have finished disposing and their running callbacks have returned.

Disposing a scope invalidates its handles, disposes children in creation order, then runs scope cleanups and stops effects in reverse registration order. An effect runs its registered cleanups in reverse order before its next run or when stopped.

Creating a child scope, signal, computed, or effect in a disposed scope panics at the caller's line. Reading or writing a disposed handle with `get`, `peek`, or `set` does the same.

```odin
Game :: struct {
	score: px.Signal(int),
	doubled: px.Computed(int),
}

scope := px.scope_create()
defer px.dispose(scope)
game := Game{score = px.signal(scope, 0)}
game.doubled = px.computed(scope, &game, proc(g: ^Game) -> int { return px.get(g.score) * 2 })
px.effect(scope, &game, proc(g: ^Game) { fmt.println(px.get(g.doubled)) })
px.set(game.score, 10)
```

Run `pnpm nx run odin:odin-check` for compiler checks, `pnpm nx run odin:odin-lint` for source lint, or `pnpm nx run odin:odin-test` for the debug suite with AddressSanitizer and memory tracking. The pre-push hook checks and lints affected Odin projects. The required CI Odin job uses the pinned compiler to lint, test and build selected Odin projects.

The TypeScript tests include cases specific to that API.

- Single disposal errors, aggregated errors, and throwing effect cleanups rely on exceptions. Odin callbacks handle failures within the callback.
- Active-scope restoration and rejection of implicit nested effects rely on ambient ownership. Odin callbacks specify a scope when creating an effect.
- Async scope restoration relies on `scope.run` and a promise continuation. Odin uses explicit scope handles.
- `watched` and `unwatched` assertions rely on optional Preact subscription hooks. The port tests subscription behavior through observable effect runs.

The frame write queue and effects deferred until `onInit` are not ported.

## Drawing and animation

Objects are ordered in a tree. Create a root with `object_create(scope)` and add containers, graphics, sprites, or text with `object_add(parent, kind)`. Set object fields directly, or use `bind(object, &object.field, signal_or_computed)`. The source should live at least as long as the binding. Destroy an object with `destroy(object)` to release its scope and descendants. Sprite textures and TrueType font bytes are borrowed.

Use `draw(object, data, callback)` to build graphics from paths, fills, and centered strokes. `vertical_gradient_rect` draws a rectangle with vertex colors and alpha from ordered stops spanning 0 at the top to 1 at the bottom. Reads in the callback are tracked, so changes rebuild the local geometry without rebuilding unrelated objects. Text uses stb_truetype for UTF-8 glyphs, spacing and kerning, multiline alignment, outline, and fallback per glyph. The frame builder caches coverage at the supplied backing-pixel scale.

Initialize a `Frame` with `frame_init`, then call `frame_build(&frame, root, device_scale)` to reuse its vertex, index, and draw command buffers. A command with a nil texture uses vertex colors. Other commands reference RGBA or single-channel coverage pixels. The backend can use each texture's revision to detect new atlas data. Call `frame_destroy` when the backend stops using the frame.

Use `tween(&tweens, owner, signal, steps)` to animate a float signal. A step samples its start after its delay, publishes its exact endpoint, and calls its completion callback. Disposing the returned scope cancels the sequence. Advance the list with `tweens_advance` and pass the pause state to stop time while paused. Call `tweens_destroy` to release its reusable snapshot storage.

The check target covers native and `js_wasm32`. On Linux, if the pinned compiler ships without native stb archives, the test and Linux build targets compile them from the bundled sources using `cc` and `ar`. Type checks use placeholder archives because they skip linking. The temporary compiler overlays live under `dist/odin`.

The [Lantern Harbor example](../../apps/native/lantern-harbor/README.md) exercises drawing and scope disposal across the menu, instructions, patrol, pause, and both debriefs. Its best score lasts while the game is open.
