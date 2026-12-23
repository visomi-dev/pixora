# ADR 0010 · On-demand rendering

## Status

Accepted. Michael approved this change on 2026-12-23 in VIS-329.

## Context

Pixora draws every tick, including when a menu or a paused scene has no visual changes. Input, scene transitions, and game logic still need the ticker during those quiet frames.

## Decision

Default to `render: 'on-demand'` before the first alpha. Keep the ticker active and check for a pending draw after viewport changes, scene transitions, input, updates, bindings, layout, and 3D projection. Reuse the active object update snapshot to draw during updates and tweens. Expose `app.requestRender()` for direct PixiJS changes and `render: 'always'` for continuous drawing.

## Alternatives considered

- **Draw every tick by default.** Keeps automatic drawing for direct PixiJS changes but spends renderer time on unchanged frames.
- **Stop the ticker when the scene is idle.** Requires separate wake-up paths for input, transitions, and scheduled work.
- **Watch PixiJS mutations.** Would couple Pixora to renderer internals and provide incomplete coverage of externally updated resources.

## Consequences

Static scenes can skip draws while keeping input and scene work responsive. Applications that mutate PixiJS displays outside updates and tweens need to request a draw or choose continuous rendering. Shared-ticker animations and video or canvas textures need the same handling.

PixiJS generates `HTMLText` textures asynchronously during rendering. In on-demand mode Pixora observes the app renderer's texture promise and schedules a follow-up draw when the texture is ready.
