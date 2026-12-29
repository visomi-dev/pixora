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

Disposal is synchronous for scopes that are free to close. A scene hook keeps the scene and its root live, an input or gesture notice keeps its view live, and an event emission keeps its bus live. Each listener or effect can dispose its own live scope and continue using it through the callback. A request to dispose one of these scopes or an ancestor waits until the active deliveries that need it finish, including nested deliveries. While waiting, `disposed(scope)` returns false and its handles remain valid. An app that closes during a frame releases its resources at the end of that frame. Keep caller-owned callback data and dependencies from other scopes alive for as long as the callback uses them.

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

Initialize a `Frame` with `frame_init`, then call `frame_build(&frame, root, device_scale)` to reuse its vertex, index, and draw command buffers. A command with a nil texture uses vertex colors. Other commands reference RGBA or single-channel coverage pixels. Both backends use the texture revision to detect new atlas data. Registry textures also carry their lifetime so the backend can delete their GPU uploads on unload. Draw spans batch by texture and blend. Paired mask commands share one index span, and paired layer commands reference one entry in `Frame.layers`. An ordinary frame keeps its existing geometry batching and uses no layer storage. Call `frame_destroy` when the backend stops using the frame.

| Stage A piece                                        | Status               | Odin API and behavior                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Affine transforms                                    | Ported               | `x`, `y`, `rotation`, `scale`, `scale_axes`, `skew` and `pivot` compose in PixiJS order.                                                                                                                                                                                                                                                                                                     |
| Tint and blend                                       | Ported               | `tint` multiplies through ancestors. `blend` supports inherit, normal, add, multiply and screen.                                                                                                                                                                                                                                                                                             |
| Child order and reparenting                          | Different equivalent | `object_move_before` uses sibling pointers. `object_reparent` appends and preserves the world pose, including across reflections, and transfers scope ownership. It returns false for cycles or a singular destination.                                                                                                                                                                      |
| Sprite anchor and atlas frame                        | Ported               | `Sprite.anchor` uses normalized coordinates. `Sprite.source` selects a rectangle in texture pixels, with the full texture as the default.                                                                                                                                                                                                                                                    |
| Text anchor, wrap and alignment                      | Different equivalent | `Text.wrap_width` wraps at word boundaries with existing TrueType metrics and preserves hard line breaks. A long word can overflow. Alignment and anchor use the measured block. Labels fit their text to explicit slot dimensions.                                                                                                                                                          |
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
| Desktop host                    | Different equivalent | `desktop.run(&app, options, data, game)` owns the SDL window and drives the app. `Options` sets the initial window size and title. Optional typed `Game` callbacks handle startup, shutdown and resize. The host queues input for the app.                            |
| Browser host                    | Different equivalent | `runWeb` mounts the canvas and WASM with optional controls and status. Call `web.init` from WASM startup and `web.run` from the exported animation step. WASM embeds the same GLSL as desktop. WebGL keeps the last frame available for canvas reads between draws.   |
| App and background              | Different equivalent | `app_create`, `app_run`, and `app_destroy` own the root, viewport, scenes, and frame buffers. Both backends draw the same `App_Render` data, including the current background.                                                                                        |
| Ticker                          | Ported               | `Ticker` caps elapsed milliseconds at 100 ms by default. Pausing skips updates and tweens while viewport changes, transitions, and redraws continue.                                                                                                                  |
| Render on demand                | Ported               | `request_render` coalesces redraws. Object moves, reparenting, masks, bindings, scene work and surface changes invalidate the app. Idle ticks skip frame assembly, upload and presentation. Resize, WebGL restoration and SDL expose or restore wake an idle surface. |
| Viewport                        | Different equivalent | Both hosts supply size, backing-pixel ratio and safe bounds. Resize follows the surface. Fit centers and clips the design. Each backend uses the published placement and logical size for projection and filter sampling.                                             |
| Scene stack and hooks           | Different equivalent | `scene_go_to`, `scene_push`, and `scene_pop` queue transitions. Preparation polls at frame start with an explicit cancellation scope. Results are values and failed entries leave the live stack intact. Modal entries pause the scenes below them.                   |
| Event bus                       | Different equivalent | `Event_Bus(Key, Payload)` uses explicit scopes and typed callback data. `event_on`, `event_once`, `event_off`, `event_emit`, and `event_clear` preserve synchronous subscription order and permit removal during dispatch.                                            |
| TypeScript-specific integration | Left out             | Dependency injection, class hooks, the PixiJS renderer selector, HTML text, and WebGPU recovery are specific to the TypeScript runtime. Layout flushes before frame assembly.                                                                                         |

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
cp libs/odin/web/host.mjs libs/odin/web/surface.mjs libs/odin/web/input.mjs \
  libs/odin/web/accessibility.mjs libs/odin/web/textures.mjs \
  libs/odin/web/webgl-effects.mjs dist/odin/web-example/
python3 -m http.server 15190 --bind 127.0.0.1 --directory dist/odin/web-example
```

## Input

Both hosts queue `Input_Event` values. Pointer positions arrive in logical viewport coordinates, including positions outside the fitted area during a capture. Each frame publishes the viewport, commits the next scene transition, applies queued input in capture order, then runs app and scene updates. Input queued by a callback waits for the next frame. A press followed by a release in one frame delivers both callbacks with the corresponding held state. Both edge queries are true in that frame and the final held state is false. Resets clear held keys without sending synthetic releases.

Use `app.input.view` for app-wide input and `scene.input` for scene-local input. With a modal anywhere in the stack, only the top scene receives keyboard, pointer and gesture input. A scene that gains input starts with a clean state and skips events queued before activation. Device motion is app-wide. Input delivery leaves redraws on demand. An effect that changes retained drawing invalidates it through the usual path. After writing a display field directly, call `request_render` if the display actually changed.

Every `pointer_on` notice keeps the target and its owned values live through delivery, including when a listener requests its destruction. Once delivery ends, teardown sends one `Cancel` for each remaining capture with its last delivered sample. During those callbacks the target reports no held pointers, and its scope and children are still live. A final `Cancel` can run during teardown of a wider scope, so the callback should rely on the target's live state and any other dependencies it owns explicitly.

| Stage C piece                              | Status               | Odin API and behavior                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Host queue and coordinates                 | Different equivalent | `app_queue_input` takes the same value types on SDL and the browser. Both hosts use the viewport placement. The browser and Odin queues reuse storage, and Lantern Harbor keeps its existing game controls.                                                                                                                                                                                                        |
| Keyboard                                   | Ported               | `input_on` delivers physical `Key_Code` transitions. `key_held`, `key_pressed`, and `key_released` expose a view's frame state. The browser scopes keys to the canvas and can share non-activation keys from its buttons with `shareButtonKeys`. Composition and repeats are ignored.                                                                                                                              |
| Object pointer and drags                   | Different equivalent | `pointer_on` enables retained hit testing and scopes enter, leave, start, move, end, cancel and tap callbacks. Primary presses capture independently, drags resolve local positions during dispatch and retain the queued viewport position, and a tap requires release on the target within four viewport units of the press. `Object.interaction` supports passive traversal, disabled branches and static hits. |
| Modal and lifecycle routing                | Ported               | Input follows the top scene while a modal exists. Blur, hidden surfaces and scene deactivation clear held state and cancel captures and gestures. Object disposal cancels its captures with their last delivered samples.                                                                                                                                                                                          |
| Gestures                                   | Ported               | `gesture_touching`, `gesture_latest` and `input_on` expose tap, long press, four swipe directions, pinch and spread. The input phase advances long presses from host timestamps. Pinch and spread retain the starting distance and throttle changes against the last reported scale.                                                                                                                               |
| Virtual button                             | Different equivalent | `virtual_button_create` draws a circular control and exposes a held signal shared by all its contacts. Captions use a supplied font. Change styling with `virtual_button_style`.                                                                                                                                                                                                                                   |
| Virtual joystick                           | Different equivalent | `virtual_joystick_create` draws the pad and knob and exposes plain normalized axes, magnitude and angle. The first contact owns travel until release or cancellation.                                                                                                                                                                                                                                              |
| Virtual gamepad                            | Different equivalent | `virtual_gamepad_create` combines the joystick and named buttons. `virtual_gamepad_configure` preserves held state for retained names and returns false for invalid names. `virtual_gamepad_pressed` queries the held state by name.                                                                                                                                                                               |
| Device motion                              | Different equivalent | `motion_start` and `motion_stop` control the app-wide session. `permission` reports unavailable, prompt, granted or denied. The browser publishes available acceleration and orientation axes. SDL's accelerometer supplies acceleration including gravity and its gyroscope supplies rotation rate.                                                                                                               |
| PixiJS and browser-specific input features | Left out             | PixiJS event bubbling, synthetic hover for stationary pointers on dynamic objects, and DOM listener injection depend on PixiJS or the DOM. Virtual controls accept layout slots. SDL does not synthesize linear acceleration or orientation from its raw sensor streams.                                                                                                                                           |

The [desktop example](examples/desktop/main.odin) registers `move_box` with `px.input_on(&app.input.view, .Key, app.scope, &controls, move_box)`. Each right-arrow press moves the rectangle once.

```odin
// Uses the shared app without scene payloads.
Example_App :: px.App(struct {})

// Supplies the scene node and app to the key callback.
Controls :: struct {
	app: ^Example_App,
	box: ^px.Object,
}

// Moves a retained rectangle and invalidates its frame on a press.
move_box :: proc(controls: ^Controls, notice: px.Input_Notice) -> string {
	key := notice.(px.Key_Event)

	if key.key == .Right && key.down {
		controls.box.x += 8
		px.request_render(controls.app)
	}

	return ""
}
```

In the browser, `runWeb` returns `requestMotionPermission`. Call it directly from a native user gesture such as a button click. Once `app.input.motion.permission` publishes `.Granted`, the game can call `motion_start(&app.input.motion)` and read its latest values. Missing axes are represented by `nil`. Stopping preserves published samples and drops queued samples from the old session.

## Assets, layout and UI

Initialize an `Asset_Registry` with a manifest and keep the registry and its definitions at stable addresses. Use `desktop.asset_reader()` for file paths and `web.asset_reader()` for browser fetches. Embedded bytes work with either host and in headless tests. Start with `asset_load` or `asset_load_bundle` and poll a pending `Asset_Lease` during scene preparation or the app tick. Each lease reports a status, ready fraction and failed name by value. Keep a ready lease while any sprite, panel or text borrows its asset. Dispose its owner or call `asset_unload` after clearing those references.

Register a root with `layout_root(&app.layout, host, bounds, options)`. Add a direct child with `layout_add`, then use its slot to lay out its own children. `f32` dimensions are logical units, `Percent(100)` takes the full padded parent axis, and omitted dimensions are intrinsic. Apply options with `layout_update` from a game callback or a scoped effect. The layout phase follows app and scene updates and precedes frame assembly. Invalid percentage constraints leave the previous allocation in place and set `root.error`. Call `layout_invalidate` after raw geometry edits that change a slot's intrinsic bounds. Disposing a layout slot restores standalone positioning and sizing. The slot handle expires at detach.

The browser derives native controls from the live display tree. Button names come from `accessible_name`, with captions as the default. In a list, off-window buttons retain a small focus target at the nearest clipped edge. Focusing a button reveals it through its containing lists. SDL uses Tab and Shift+Tab within the app. The browser uses the page's Tab order.

Text values, captions, and accessible names borrow their current bytes from the caller. Replace a borrowed value before releasing its storage, between frames. To reuse a fixed buffer, rewrite it and pass the result to the corresponding style procedure again. Layout observes the current contents of raw `Text.value` in a slot. After changing raw text outside layout, call `request_render`. The accessibility snapshot owns its name copies through the next app frame.

Layout processes registered roots from outer to inner. UI visits the branches with controls in scene draw order. Held scrolling keys repeat, and button activation and Tab respond to the initial press.

| Stage D piece                     | Status               | Odin API and behavior                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Named registry and bundles        | Different equivalent | `asset_registry_init`, `asset_has`, `asset_load`, `asset_load_bundle`, `asset_poll`, `asset_get` and `asset_unload` use explicit leases and return values. A registry shares reads and decoded resources across its owners. Bundle readiness is atomic and a failure rolls back that lease.                                                                                                                                         |
| Host sources and cancellation     | Different equivalent | Embedded slices are borrowed by the manifest. SDL reads files and the browser fetches with an abort signal. The final claim cancels pending reads. Path and decode failures are reported by value.                                                                                                                                                                                                                                  |
| Textures and GPU ownership        | Ported               | stb decodes image bytes. Unloading the last lease evicts the GPU resource on both hosts. A fresh upload can reuse the same registry address. WebGL recreates uploads after context restoration.                                                                                                                                                                                                                                     |
| Spritesheets                      | Different equivalent | `Sheet_Frame` declares named unrotated rectangles in an image and `Sheet_Animation` supplies ordered frame names. Use `sheet_frame` to get a sprite and `sheet_animation` to look up a sequence. Odin declarations supply the atlas metadata.                                                                                                                                                                                       |
| Fonts and raw assets              | Different equivalent | The asset registry reads TrueType outlines into the existing font API. Raw assets return read-only-by-convention byte slices for game-specific parsing.                                                                                                                                                                                                                                                                             |
| Layout roots and slots            | Different equivalent | `layout_root`, `layout_add`, `layout_set_bounds`, `layout_update`, `layout_invalidate` and `layout_detach` cover viewport, safe-area and fixed roots. Anchor, row and column support alignment, gap, padding, margins, offsets, percentages, intrinsic sizes and optional root pixel snapping.                                                                                                                                      |
| Virtual control slots             | Ported               | Register the virtual button, joystick or gamepad root in layout. Virtual controls fit their allocated box and retain their input state.                                                                                                                                                                                                                                                                                             |
| Labels and fitting                | Different equivalent | `label_create` and `label_style` wrap using the allocated width. An optional minimum fits text against explicit dimensions using the supplied font's metrics.                                                                                                                                                                                                                                                                       |
| Panels                            | Ported               | `panel_create` and `panel_style` support rounded fills, strokes, nine-slice texture art and layout padding.                                                                                                                                                                                                                                                                                                                         |
| Buttons and accessibility         | Different equivalent | `button_create` and `button_style` expose a state signal, typed activation, optional icons, focus and state art. The browser mirrors `ui_controls` as ordered native elements with current names, bounds and disabled state.                                                                                                                                                                                                        |
| Scroll lists and wheel            | Different equivalent | `scroll_list_create`, `scroll_list_style`, `scroll_to` and `scroll_into_view` provide clipped, padded columns with drag capture, inertia, scrolling keys and focus reveal. `Wheel_Event` uses the same queue on both hosts. The browser cancels the page default when the latest UI frame can consume the vertical wheel delta. Nested lists chain to their parent at an edge, and the page scrolls when the chain is at its limit. |
| PixiJS loader and DOM integration | Left out             | PixiJS parser extensions, automatic URL format selection, atlas rotation and trimming, web font families and DOM font readiness rely on the PixiJS or browser runtime. Stage D uses explicit image, font and layout inputs.                                                                                                                                                                                                         |

This example builds a button anchored to the safe area's lower right. It demonstrates typed activation with a caller-owned counter. A host can drive the app after setup.

```odin
package main

import px "pixora:src"

// Counts button activations.
activate :: proc(count: ^int) {
	count^ += 1
}

main :: proc() {
	app: px.App(struct {})
	button: px.Button
	count: int

	if !px.app_create(&app) { return }

	defer px.app_destroy(&app)

	root, error := px.layout_root(&app.layout, app.root, px.Layout_Viewport.Safe_Area)

	if error != .None { return }

	style := px.Button_Style {
		accessible_name = "Continue",
	}

	if !px.button_create(&button, app.root, style, &count, activate) { return }

	px.layout_add(root, button.panel.object, {anchor = {.End, .End}, margin = {0, 16, 16, 0}})
}
```

The check target covers the platform-free package on native and `js_wasm32`, the desktop package on Linux and Windows, the browser bridge on `js_wasm32`, and the native test helpers. It checks for constant initializers on globals. The test target runs the headless core and desktop tests and the browser helper tests. Tests that create scopes, objects, apps or scenes use `test_support` to track leaks and expose individual heap frees to AddressSanitizer. Build and test code generation use the pinned SDK sources as shipped. When native stb archives are missing, the test and Linux build targets compile them from the bundled sources using `cc` and `ar`. Type checks only need placeholder archives. These temporary stb directories live under `dist/odin`.

The [Lantern Harbor example](../../apps/native/lantern-harbor/README.md) exercises drawing and scope disposal across the menu, instructions, patrol, pause, and both debriefs. Its best score lasts while the game is open.
