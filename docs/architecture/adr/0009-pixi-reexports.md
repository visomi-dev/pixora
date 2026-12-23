# ADR 0009 · Re-export PixiJS from Pixora

## Status

Accepted. Michael requested this change on 2026-12-23 in VIS-327.

## Context

Game code uses PixiJS display objects and types alongside Pixora's signals, scenes, and game objects. Both already share the game's PixiJS peer dependency.

## Decision

Re-export the named exports of `pixi.js` unchanged from `pixora` using `export *`. Keep Pixora's exports explicit and preserve the external PixiJS peer in JavaScript and declarations. Continue importing PixiJS subpaths from `pixi.js` and upstream 3D symbols from `@pixi/3d`. The Pixora API reference documents its explicit exports and refers readers to the [PixiJS API reference](https://pixijs.download/v8.24.0/docs/) for PixiJS names.

## Alternatives considered

- **A `pixora/pixi` subpath.** Keeps names separate and requires a second import.
- **A namespace export.** Requires qualified member access such as `PIXI.Container`.
- **An explicit list.** Requires maintaining a second list of PixiJS exports across releases.
- **Keep separate package imports.** Preserves the existing two-import pattern in game code.

## Consequences

PixiJS's public API becomes part of Pixora's public surface. Adopting a new PixiJS major requires a Pixora major. Editors can suggest either `pixora` or `pixi.js` for the same symbol. Both paths refer to the same export when they resolve to the same installed peer.

Before upgrading PixiJS, run the export collision guard and resolve any conflict before shipping. If a consumer installs a compatible later PixiJS 8 release that introduces a collision, Pixora's explicit name wins at `pixora`. The upstream export remains available directly from `pixi.js`.
