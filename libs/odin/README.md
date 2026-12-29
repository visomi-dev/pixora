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

## App and platform hosts

Create a caller-owned `App(Payload)` at a stable address with `app_create`. Both hosts measure their surface before calling `app_run`. The app applies the latest measurements before advancing a scene transition and running updates. A visible redraw submits the app's frame, logical size, placement, density and background to the host. The frame already uses density to rasterize text.

Use `app_on_tick` for app-wide work, such as an existing game loop. The callback gets clamped milliseconds and visibility. Request rendering after raw display writes in this callback or outside a scene update. Use the app's scope for app-lifetime resources and release the app with `app_destroy`.

Register a typed setup procedure with `scene_register`. Setup gets an offstage root and a scene scope. Use `scene_on_prepare` for ordered preparation steps and put pending work under `scene.preparation` so cancellation runs before exit. `scene_on` adds enter, exit, pause, and resume hooks. `scene_on_update` adds active-frame work. Keep optional `Scene_Result` receipts and any borrowed request data alive until the transition settles. Hook error strings must stay valid until the caller can read the result.

| Stage B piece                   | Status               | Odin API and behavior                                                                                                                                                                                                                                                 |
| ------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop host                    | Different equivalent | `desktop.run(&app, options, data, game)` owns the SDL window and drives the app. `Options` sets the initial window size and title. Optional typed `Game` callbacks handle startup, shutdown, resize and SDL events.                                                   |
| Browser host                    | Different equivalent | `runWeb` mounts the canvas and WASM with optional controls and status. Call `web.init` from WASM startup and `web.run` from the exported animation step. WASM embeds the same GLSL as desktop. WebGL keeps the last frame available for canvas reads between draws.   |
| App and background              | Different equivalent | `app_create`, `app_run`, and `app_destroy` own the root, viewport, scenes, and frame buffers. Both backends draw the same `App_Render` data, including the current background.                                                                                        |
| Ticker                          | Ported               | `Ticker` caps elapsed milliseconds at 100 ms by default. Pausing skips updates and tweens while viewport changes, transitions, and redraws continue.                                                                                                                  |
| Render on demand                | Ported               | `request_render` coalesces redraws. Object moves, reparenting, masks, bindings, scene work and surface changes invalidate the app. Idle ticks skip frame assembly, upload and presentation. Resize, WebGL restoration and SDL expose or restore wake an idle surface. |
| Viewport                        | Different equivalent | Both hosts supply size, backing-pixel ratio and safe bounds. Resize follows the surface. Fit centers and clips the design. Each backend uses the published placement and logical size for projection and filter sampling.                                             |
| Scene stack and hooks           | Different equivalent | `scene_go_to`, `scene_push`, and `scene_pop` queue transitions. Preparation polls at frame start with an explicit cancellation scope. Results are values and failed entries leave the live stack intact. Modal entries pause the scenes below them.                   |
| Event bus                       | Different equivalent | `Event_Bus(Key, Payload)` uses explicit scopes and typed callback data. `event_on`, `event_once`, `event_off`, `event_emit`, and `event_clear` preserve synchronous subscription order and permit removal during dispatch.                                            |
| TypeScript-specific integration | Left out             | Dependency injection, class hooks, the PixiJS renderer selector, HTML text, and WebGPU recovery are specific to the TypeScript runtime. Scene input routing and layout-dependent draw triggers belong to the input and layout stages.                                 |

### Minimal desktop app

The default Resize viewport follows the SDL window. The rectangle is drawn on demand in logical units.

```odin
package main

import "core:os"

import desktop "pixora:desktop"
import px "pixora:src"

// Opens a fluid viewport with one static rectangle.
main :: proc() {
	app: px.App(struct {})

	if !px.app_create(&app, {background = 0x102038}) { os.exit(1) }

	box := px.object_add(app.root, .Graphics)

	px.rect(&box.graphics, 40, 30, 120, 80)
	px.fill(&box.graphics, 0x80cca8)
	ok := desktop.run(&app, {title = "Pixora example", size = {320, 240}}, &app)

	px.app_destroy(&app)

	if !ok { os.exit(1) }
}
```

Build the [desktop example](examples/desktop/main.odin) from the workspace root with the pinned SDK and SDL3 available.

```sh
mkdir -p dist/odin
sh tools/odin-lint/strict-odin.sh --native-stb build libs/odin/examples/desktop \
  -collection:pixora=libs/odin -out:dist/odin/desktop-example
./dist/odin/desktop-example
```

### Minimal browser app

The [WASM entry point](examples/web/main.odin) uses the same viewport and drawing API. To use Fit on either host, pass `viewport = {mode = .Fit, design = {320, 240}}` in the app options.

```odin
package main

import px "pixora:src"
import web "pixora:web"

@(private)
app: px.App(struct {})

// Builds the scene once when WebAssembly starts.
main :: proc() {
	web.init()

	if !px.app_create(&app, {background = 0x102038}) { return }

	box := px.object_add(app.root, .Graphics)

	px.rect(&box.graphics, 40, 30, 120, 80)
	px.fill(&box.graphics, 0x80cca8)
}

// Lets the browser host advance the app on each animation frame.
@(export)
step :: proc(seconds: f64) -> bool {
	if web.run(&app, seconds) { return true }

	close()

	return false
}

// Releases the scene when the browser host unmounts.
@(export)
close :: proc() {
	px.app_destroy(&app)
}
```

The [HTML page](examples/web/index.html) gives the canvas a CSS size and connects the WASM entry points.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />

    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />

    <title>Pixora example</title>

    <style>
      body {
        margin: 0;
      }

      canvas {
        display: block;
        width: 100vw;
        height: 100vh;
      }
    </style>

    <script src="./odin.js" defer></script>

    <script type="module">
      import { runWeb } from './host.mjs';

      await runWeb({
        canvas: document.querySelector('canvas'),
        wasm: './example.wasm',
        exports: { destroy: 'close' },
      });
    </script>
  </head>

  <body>
    <canvas tabindex="0" aria-label="Pixora example"></canvas>
  </body>
</html>
```

Build and serve the example from the workspace root. The runtime needs the WASM file and JavaScript modules.

```sh
mkdir -p dist/odin/web-example
sh tools/odin-lint/strict-odin.sh build libs/odin/examples/web -collection:pixora=libs/odin \
  -target:js_wasm32 -out:dist/odin/web-example/example.wasm
cp "$(odin root)/core/sys/wasm/js/odin.js" libs/odin/examples/web/index.html dist/odin/web-example/
cp libs/odin/web/host.mjs libs/odin/web/surface.mjs libs/odin/web/webgl-effects.mjs dist/odin/web-example/
python3 -m http.server 15190 --bind 127.0.0.1 --directory dist/odin/web-example
```

The check target covers the platform-free package on native and `js_wasm32`, the desktop package on Linux and Windows, and the browser bridge on `js_wasm32`. The test target runs the headless core and desktop tests and the browser helper tests. It checks for constant initializers on globals. Build and test code generation use the pinned SDK sources as shipped. When native stb archives are missing, the test and Linux build targets compile them from the bundled sources using `cc` and `ar`. Type checks only need placeholder archives. These temporary stb directories live under `dist/odin`.

The [Lantern Harbor example](../../apps/native/lantern-harbor/README.md) exercises drawing and scope disposal across the menu, instructions, patrol, pause, and both debriefs. Its best score lasts while the game is open.
