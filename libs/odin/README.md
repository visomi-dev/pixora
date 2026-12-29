# Pixora in Odin

Pixora's unpublished Odin package has an API analogous to the TypeScript library. It uses Odin procedures, explicit scopes and caller-owned callback data, and runs with Odin `dev-2026-12a`.

Use a struct of signals as a store for state that changes occasionally, such as scores, screens and button states, and for values animated by tweens. Pass the store or the individual handles each scene needs as parameters. Keep positions and other simulation data that update every frame in plain structs and arrays. The frame builder can read those values directly.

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

From the workspace root, run `pnpm nx run odin:odin-check` for compiler checks, `pnpm nx run odin:odin-lint` for formatting and lint, or `pnpm nx run odin:odin-test` for the debug suite with AddressSanitizer and memory tracking. Use `odinfmt` from OLS `dev-2026-12` with the root `odinfmt.json`. The pre-commit hook formats and lints staged Odin files. The pre-push hook checks and lints affected Odin projects. The required CI Odin job runs format checks, lint, tests with their compiler checks, and the WebAssembly build for selected projects.

The TypeScript tests include cases specific to that API.

- Single disposal errors, aggregated errors, and throwing effect cleanups rely on exceptions. Odin callbacks handle failures within the callback.
- Active-scope restoration and rejection of implicit nested effects rely on ambient ownership. Odin callbacks specify a scope when creating an effect.
- Async scope restoration relies on `scope.run` and a promise continuation. Odin uses explicit scope handles.
- `watched` and `unwatched` assertions rely on optional Preact subscription hooks. The port tests subscription behavior through observable effect runs.

The frame write queue and effects deferred until `onInit` are not ported.

## Drawing and animation

Objects are ordered in a tree. Create a root with `object_create(scope)` and add containers, graphics, sprites, or text with `object_add(parent, kind)`. Set object fields directly, or use `bind(object, &object.field, signal_or_computed)`. Objects compose position, rotation and skew in radians, uniform scale times `scale_axes`, and a local `pivot`. Tint multiplies through the tree. Blend defaults to `.Inherit`, with `.Normal` at the root. The source should live at least as long as the binding. Destroy an object with `destroy(object)` to release its scope and descendants. Sprite textures and TrueType font bytes are borrowed.

Use `draw(object, data, callback)` to build graphics from paths, fills, and centered strokes. `vertical_gradient_rect(graphics, origin, size, stops)` draws vertex colors and alpha from ordered stops spanning 0 at the top to 1 at the bottom. Reads in the callback are tracked, so changes rebuild the local geometry without rebuilding unrelated objects. Text uses stb_truetype for UTF-8 glyphs, spacing and kerning, multiline alignment, outline, and fallback per glyph. The frame builder caches coverage at the supplied backing-pixel scale.

For flat data, create a `.Frame_Draw` node and register `frame_draw(object, data, callback)`. Each `frame_build` calls the callback with the borrowed `Frame_Draw` context when it visits that visible node. Use `frame_place_graphics(draw, graphics, local_transform)` to place prebuilt geometry and `frame_place_object(draw, root)` to draw a detached subtree alongside it when needed. Placements inherit the affine transform, tint, blend and alpha, and appear in callback order. Keep the input data, graphics, and any detached objects alive through traversal. You can build standalone meshes in zero-initialized `Graphics` values and release their buffers with `graphics_destroy`. The frame reuses its buffers once they have enough capacity for the geometry.

Attach masks with `object_set_mask(object, mask)`. Pass a local `Rect` or a Graphics object positioned in scene coordinates, and pass `nil` to clear the mask. A Graphics source contributes its own painted geometry, follows its ancestors’ transforms and visibility, and stays out of the color pass while used as a mask. Destroying the source clears its references.

Set `Object.filters` to a borrowed slice of `Filter` values. The frame renders the subtree to a transparent layer and applies the filters in slice order. Keep the slice alive through submission. A mask on the filtered object clips the composed result. Masks inside the filtered subtree clip its input. Use `Alpha_Filter` for group opacity, `Color_Matrix` for four straight-RGBA rows with normalized offsets, and `Blur_Filter` for a separable five-tap Gaussian whose strength is the sample spacing in frame units.

Initialize a `Frame` with `frame_init`, then call `frame_build(&frame, root, device_scale)` to reuse its vertex, index, and draw command buffers. A command with a nil texture uses vertex colors. Other commands reference RGBA or single-channel coverage pixels. The backend can use each texture's revision to detect new atlas data. Draw spans batch by texture and blend. Paired mask commands share one index span, and paired layer commands reference one entry in `Frame.layers`. An ordinary frame keeps its existing geometry batching and uses no layer storage. Call `frame_destroy` when the backend stops using the frame.

| Stage A piece                                        | Status               | Odin API and behavior                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Affine transforms                                    | Ported               | `x`, `y`, `rotation`, `scale`, `scale_axes`, `skew` and `pivot` compose in PixiJS order.                                                                                                                                                                                                                                                                                                     |
| Tint and blend                                       | Ported               | `tint` multiplies through ancestors. `blend` supports inherit, normal, add, multiply and screen.                                                                                                                                                                                                                                                                                             |
| Child order and reparenting                          | Different equivalent | `object_move_before` uses sibling pointers. `object_reparent` appends and preserves the world pose, including across reflections, and transfers scope ownership. It returns false for cycles or a singular destination.                                                                                                                                                                      |
| Sprite anchor and atlas frame                        | Ported               | `Sprite.anchor` uses normalized coordinates. `Sprite.source` selects a rectangle in texture pixels, with the full texture as the default.                                                                                                                                                                                                                                                    |
| Text anchor, wrap and alignment                      | Different equivalent | `Text.wrap_width` wraps at word boundaries with existing TrueType metrics and preserves hard line breaks. A long word can overflow. Alignment and anchor use the measured block. Label fitting with layout slots belongs to the layout stage.                                                                                                                                                |
| Graphics paths                                       | Ported               | `ellipse`, `arc`, `quadratic_to`, `bezier_to` and `close_path` feed the retained fill and stroke mesh.                                                                                                                                                                                                                                                                                       |
| Graphics holes and additional PixiJS path primitives | Left out             | Pixora core and its examples have no use for holes, tangent arcs or SVG arc paths.                                                                                                                                                                                                                                                                                                           |
| Subtree masks                                        | Different equivalent | `object_set_mask` emits stencil geometry around the subtree. Both hosts support 255 nested masks per render target.                                                                                                                                                                                                                                                                          |
| Alpha and color matrix filters                       | Ported               | `Alpha_Filter` scales premultiplied group color and coverage. `Color_Matrix` applies the four rows in straight color.                                                                                                                                                                                                                                                                        |
| Blur                                                 | Different equivalent | `Blur_Filter` uses PixiJS's five-tap Gaussian weights in one separable pass pair. Kernel and quality options are outside this API.                                                                                                                                                                                                                                                           |
| Bounds, points and hits                              | Different equivalent | `object_local_bounds` and `object_world_bounds` return axis-aligned retained bounds with mask intersections. `object_transform`, `object_world_transform`, `object_to_world` and `object_to_local` expose the affine mapping. `object_hit_test` walks front to back, testing retained geometry and ancestor masks. Dynamic `Frame_Draw` placements are available only during frame assembly. |
| Other PixiJS drawing features                        | Left out             | Advanced blend modes, sprite or inverse masks, filter sampling and quality options, and atlas rotation or trimming are outside the Stage A callers.                                                                                                                                                                                                                                          |

Use `tween(&tweens, owner, signal, steps)` to animate a float signal. A step samples its start after its delay, publishes its exact endpoint, and calls its completion callback. Disposing the returned scope cancels the sequence. Advance the list with `tweens_advance` and pass the pause state to stop time while paused. Call `tweens_destroy` to release its reusable snapshot storage.

The check target covers native and `js_wasm32`. It checks for constant initializers on globals. Build and test code generation use the pinned SDK sources as shipped. When native stb archives are missing, the test and Linux build targets compile them from the bundled sources using `cc` and `ar`. Type checks only need placeholder archives. These temporary stb directories live under `dist/odin`.

The [Lantern Harbor example](../../apps/native/lantern-harbor/README.md) exercises drawing and scope disposal across the menu, instructions, patrol, pause, and both debriefs. Its best score lasts while the game is open.
