# Pixora signals in Odin

This unpublished experiment ports Pixora's reactive primitives to one Odin package. It lives alongside the TypeScript library and runs with Odin `dev-2026-12a`.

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

Run `pnpm nx run odin:odin-check` for static checks or `pnpm nx run odin:odin-test` for the debug suite with AddressSanitizer and memory tracking. The pre-push hook runs `odin-check` alongside lint and typecheck when Nx selects the Odin project. In CI, the Odin job installs the pinned compiler when Nx selects the project.

The frame write queue and effects deferred until `onInit` belong to the game object lifecycle and remain to be ported with it.

The TypeScript tests include cases specific to that API.

- Single disposal errors, aggregated errors, and throwing effect cleanups rely on exceptions. Odin callbacks handle failures within the callback.
- Active-scope restoration and rejection of implicit nested effects rely on ambient ownership. Odin callbacks specify a scope when creating an effect.
- Async scope restoration relies on `scope.run` and a promise continuation. Odin uses explicit scope handles.
- `watched` and `unwatched` assertions rely on optional Preact subscription hooks. The port tests subscription behavior through observable effect runs.
