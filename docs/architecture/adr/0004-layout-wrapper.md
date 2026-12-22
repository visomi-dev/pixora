# ADR 0004 · Layout wrapper over a swappable engine

## Status

Accepted

Implemented in VIS-254.

## Context

Pixora needs predictable placement for HUDs, menus, and overlays. Michael ran into positioning problems with both Yoga and Pixora's old flex implementation.

The history records two regressions.

- `c4f8c64` restored per-item flex offsets and cross-axis alignment in `flex-engine.ts`. At `128ec10`, `applyTransforms` in that file still has no transform writes. Computing a rectangle and placing the displayed object need separate checks. [Flex placement patch](https://github.com/visomi-dev/pixora/commit/c4f8c641581d293f667ec8197a44d00d470a76ca)
- `c3754bc` preserved viewport dimensions at the root and changed recursion to pass the parent's measured size at a local origin of `(0, 0)`. Previously it passed each child's own position and size as its available bounds. The same change also gave legacy flex a fallback when a container had no measured size. [Viewport bounds patch](https://github.com/visomi-dev/pixora/commit/c3754bcc842b359bf653bffc0b35e5c6646b8fb6)

The remaining risks below come from the old code or the adapter design. They are hypotheses about what Michael encountered.

## Decision

Use a Pixora-owned layout wrapper. Start with one small built-in 2D adapter for anchors and stacks. Keep the old flex engine as a port candidate. Port its arithmetic if the example shooter needs flex features and the port passes the same placement tests.

### Public layout API

Layout is opt-in. Create a root with logical viewport bounds or supply a logical rectangle. Add game objects as layout items. A root or item can anchor its children or stack them in a row or column. Item options cover fixed sizes in logical pixels, intrinsic sizes, parent-relative percentages, alignment, and offsets. Container options cover padding and gap. Layout handles support updating the options, invalidating measurement for custom content, and detaching the item. The host scope disposes its root and the object scope detaches its item. Each option can be a value or a signal. Handles expose the last applied rectangle through `rect`.

Inject the layout service in a scene or game object field. This scene places a toolbar and its children in the viewport.

```ts
import { Button, inject, Label, Layout, Panel, Scene } from 'pixora';

class Hud extends Scene {
  private readonly layout = inject(Layout);

  override onInit(): void {
    const root = this.layout.root(this);
    const toolbar = this.add(Panel, { inputs: { padding: 8 } });
    const bar = root.add(toolbar, {
      anchor: { x: 'end', y: 'start' },
      offset: { x: -16, y: 16 },
      width: '50%',
      height: 'intrinsic',
      direction: 'row',
      gap: 8,
    });

    bar.add(toolbar.add(Label, { inputs: { text: 'Score 0' } }));
    bar.add(toolbar.add(Button, { inputs: { label: 'Pause', onTap: () => console.log('Pause tapped') } }));
  }
}
```

A number is in logical pixels. A percentage uses the immediate layout parent's content size after padding, along the same axis. A viewport root has explicit dimensions even when it is empty. Default item sizes are intrinsic. A parent axis sized from its children cannot supply a percentage constraint to those children on that axis. Report that configuration instead of deriving a size from previous frames. Layout rects describe allocation. Text can wrap to its allocated width, and arbitrary content can overflow or opt into fitting.

### Engine adapter contract

1. **Measure.** Pixora takes a snapshot of the layout tree, options, and available logical space. It provides a synchronous, read-only measurement callback for an item’s own content and its size constraints. The adapter uses child allocations to size nested layout containers. The result includes intrinsic size and the top-left of the bounds after anchor and pivot, at unit scale, zero rotation, and zero authored position. The adapter can request a constrained measurement for content such as wrapped text. It cannot read mounted PixiJS nodes directly.
2. **Compute.** The selected adapter takes that snapshot and measurement callback and returns one rectangle per participating item. Each rectangle uses the immediate parent's content origin and logical units. The adapter may cache its own state. Pixora chooses the adapter when creating a root and releases its state when the root is disposed. Unsupported options produce an error.
3. **Apply.** Pixora's shared bridge applies a complete result once. Layout writes translation to a dedicated wrapper container and records its allocated size separately. A content container offsets that measured top-left to the slot origin. Authored transforms still affect the displayed content inside the slot. The game object's authored position, scale, pivot, and rotation remain on its own display object. Nested layout slots attach in the parent wrapper's content coordinate space. The bridge applies parent padding once and keeps optional snapping here so all adapters use the same policy.

The app runs this phase once per frame after updates and binding writes, before render. It skips clean roots. Viewport, option, tree, text, font, and texture changes dirty the affected roots. Content that arrives during or after layout enters the next pass. An engine may iterate internally before it returns a complete result.

### Positioning risks and safeguards

| Risk                                                                                                                            | Safeguard and regression case                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A centred sprite anchor or nonzero pivot moves visible content away from the layout origin.                                     | Measure the bounds with anchor and pivot accounted for, then align their origin with the slot using a separate content container. Keep the original anchor and pivot. Verify a centred sprite and pivoted label against the same top-left slot.            |
| Layout overwrites gameplay `x` or `y`, as the old `apply-layout.ts` and `applyNewLayout` paths could.                           | Place the layout wrapper and let bindings or gameplay move the inner object. Tween an offset while its parent resizes and verify that both motions survive.                                                                                                |
| Text or sprites measure too early, leaving stale gaps after fonts or textures arrive.                                           | Measure pending content as an explicit zero-size placeholder. Invalidate on font or texture readiness and changes in text or wrap constraints. Verify that the next pass moves siblings after a deferred asset resolves.                                   |
| Scaled containers mix global bounds and local placement, or sizing changes the object's scale.                                  | Measure in local logical units with authored position, scale, and rotation removed. Keep allocation separate from display `width` and `height`. Apply coordinates in the layout parent's local space. Verify nested slots under a translated, scaled root. |
| Device resolution or repeated rounding leaves gaps or jitter.                                                                   | Keep fractional coordinates through compute. Offer opt-in snapping of final shared edges to integer renderer pixels at the current resolution for axis-aligned HUD roots. Test adjacent slots and stable positions at 1×, 1.5×, and 2×.                    |
| Repeated passes or the wrong phase use stale sizes. The old scheduler called layout inside each update flagged as layout-dirty. | Coalesce dirty roots after the binding flush and apply one result per dirty root. Queue changes raised during layout for the next frame. Test several writes in one tick and verify one pass with current sizes.                                           |
| Percentages resolve against the wrong box or the wrong axis.                                                                    | Resolve from the immediate parent's padded content area and use explicit root bounds. Assert that a 50% child inside a 240-pixel parent with 20 pixels of padding on each side is 100 pixels wide, even when the viewport is larger.                       |
| A flex adapter computes rectangles that the rendered objects never receive, or distributes gaps incorrectly.                    | Test deterministic rectangles for main-axis justification and cross-axis alignment. Also check rendered positions using the shared apply bridge.                                                                                                           |

### Engine candidates

| Candidate                                                    | Evaluation                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Built-in anchor and stack adapter, with a possible flex port | Covers common HUD and menu placement with a small, testable implementation. Reuse flex arithmetic selectively for wrapping and distribution if a real screen needs them. The old runtime and transform paths are poor port candidates. Pixora would own algorithm fixes for any flex code it ships.         |
| Yoga behind the adapter                                      | `@pixi/layout` uses `yoga-layout` 3. Calling Yoga through an adapter would isolate placement from PixiJS transforms and reuse its flex features. It would still bring Yoga's sizing semantics and WASM integration, and Michael has already rejected it for the starting engine after positioning problems. |
| Taffy through WASM, for example `taffy-layout`               | Could provide flex and grid later. The TypeScript/WASM binding adds startup, bundling, and boundary costs. Evaluate the binding's release cadence, maintainer coverage, and measurement bridge before adoption. The Rust engine's maturity alone cannot establish the maturity of its JS wrapper.           |

## Consequences

Games use one layout API across engine choices. Pixora owns coordinate conversion, display writes, and regression tests. The wrapper adds scene graph nodes for opted-in objects. The first adapter covers common HUDs and menus. A flex port adds maintenance only if adopted.

Use the example shooter's menus and HUD as the layout and visual acceptance fixtures. Run shared rectangle goldens and visual fixtures on every candidate adapter. Check viewport resize, nested padded containers, scaled and anchored objects, and delayed text and textures. Keep a regression fixture for the viewport bounds and flex placement bugs.

### Initial scope

These defaults were set when the ADR was accepted on 2026-12-20, and Michael can revisit them.

- Use the example shooter's gameplay HUD as the first fixture, followed by its pause overlay and main menu.
- The first adapter omits stack wrapping and distributed spacing.
- Text can wrap to a constrained width. Measure content as an explicit zero-size placeholder until it loads.
- Integer renderer-pixel snapping is opt-in per root. Run visual acceptance at 1× and 2×.
- Keep adapter selection internal until there is a second engine.

## Function example

The same layout can use a function scene. Both forms register with the same scene key.

```ts
import { Button, defineScene, inject, Label, Layout, onInit, Panel } from 'pixora';

const Hud = defineScene((host) => {
  const layout = inject(Layout);

  onInit(() => {
    const root = layout.root(host);
    const toolbar = host.add(Panel, { inputs: { padding: 8 } });
    const bar = root.add(toolbar, {
      anchor: { x: 'end', y: 'start' },
      offset: { x: -16, y: 16 },
      width: '50%',
      height: 'intrinsic',
      direction: 'row',
      gap: 8,
    });

    bar.add(toolbar.add(Label, { inputs: { text: 'Score 0' } }));
    bar.add(toolbar.add(Button, { inputs: { label: 'Pause', onTap: () => console.log('Pause tapped') } }));
  });
});
```
