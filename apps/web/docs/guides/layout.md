---
title: Layout and UI
description: Place HUDs and menus with anchors, stacks, and reactive game objects.
order: 11
---

## Lay out existing game objects

Inject `Layout` in your scene or game object. Create a root on a scene or another container, then register existing direct children with `root.add(object, options)`. Use the returned item handle to register its children. A root defaults to the logical viewport. Supply `bounds: { x, y, width, height }` to use a logical rectangle in the host's local space.

Call `layout.root(host)` in a function definition or `layout.root(this)` in a class. Add each item through the object that owns it.

```ts include=layout forms demo

```

The panel's `50%` width comes from the root's content width. Its label and button take the panel's full content width after padding. The panel grows vertically with its children. Change `margin.value` to move the panel, or change `score.value` to update the label.

## Keep HUDs inside the safe area

Requires Pixora `1.0.0-beta.1` or later.

Use `bounds: 'viewport'` (the default) for backgrounds and `bounds: 'safe-area'` for HUDs. The safe area avoids cutouts and other edges reserved by the browser. Its bounds are in the root host's local space. In fit mode, letterbox bars can absorb some or all of an inset.

Add this tag to the page head so the canvas can extend into the inset areas.

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

Read the logical rectangle from `app.viewport.safeArea.value`. It equals the full logical viewport when the browser supplies no insets. Pixora remeasures when the inset probe, mount, or window changes size, or when the screen orientation changes. Measurements publish at the start of the frame. If scrolling moves the mount, Pixora picks up its new position on the next remeasurement.

## Choose how siblings are placed

- Use the default anchor layout for HUD corners or centered overlays. Set each child's `anchor.x` and `anchor.y` to `start`, `center`, or `end`. An `offset` adds logical pixels after alignment.
- Use `direction: 'row'` or `'column'` with a `gap` for a stack. Set `align` for the cross axis and `justify` for placement of the whole stack on its main axis. A child's cross-axis anchor overrides `align`. Offsets move items independently of stack spacing.
- Use numbers for fixed sizes, `'intrinsic'` for measured content, and strings such as `'50%'` for a fraction of the immediate parent's content size. A percentage requires an explicit parent size on that axis. Padding can be one number or an object with individual edges.

A `Panel` uses its allocated size to draw its rounded fill and stroke. A `Button` provides a caption, tap handler, and visual states driven by pointer input. A `Label` uses PixiJS text styles and wraps at its allocated width. For plain `TextObject` content, set `wordWrap: true` on its style to opt into width constraints.

## Shrink text to fit

Requires Pixora `1.0.0-beta.1` or later.

Set `minFontSize` to a positive, finite size to fit text up to its style's font size. Text that still overflows uses the minimum. A minimum at or above the style size leaves the font size unchanged.

`Label` wraps at its allocated width and fits explicitly sized axes. Intrinsic axes can grow with the text, and a `Label` outside layout uses its style size. `Button` fits a single line with a 4-unit inset on each side and reserves the visible icon's width and its 8-unit gap when present.

Explicit line height, letter spacing, and leading scale with the font size. Stroke width and text padding stay fixed in logical units.

```ts include=fit-text

```

## Add panel and button art

Requires Pixora `1.0.0-beta.1` or later.

Set `art` to draw a nine-slice texture in place of fill, stroke, and radius. `slice` sets the borders in texture pixels, either as a single number or as `{ top, right, bottom, left }`. `scale` sets logical units per texture pixel and defaults to 1. Corners shrink to fit small boxes. Your game or `AssetRegistry` owns the textures.

Buttons can override `art` with `hoverArt`, `pressedArt`, or `disabledArt`. A state without either texture uses its fill. An `icon` sits 8 logical units before the caption, and `iconSize` sets its longest side (24 by default). For a centered icon on its own, use `label: ''` and give the button an `accessibleName`.

```ts include=panel-art forms

```

## Change layout at runtime

Pass a signal for any top-level option or call `handle.update({ ... })` to replace selected options. Read `handle.rect` after layout for the most recent allocation in the parent's content coordinates. The root uses host-local coordinates. Call `handle.invalidate()` when custom display content changes its intrinsic size. Pixora observes text, font, texture, and graphics changes for registered items.

Layout runs after binding writes and before render. Invalidations during layout take effect on a later frame. An item with a pending texture or font contributes zero intrinsic size while loading. Load web fonts through the scene's asset registry or register the faces with the document so Pixora can observe readiness.

Layout positions a wrapper around each item. The object's authored position, rotation, pivot, and scale continue to affect the content in the slot. The allocation remains independent of the display width and height. Descendant slots use their parent's slot coordinates. Enable `snap: true` on an axis-aligned root to snap slot edges at renderer resolution. The game object and scene scopes release layout automatically. Call `detach()` to remove the layout while keeping the objects alive.
