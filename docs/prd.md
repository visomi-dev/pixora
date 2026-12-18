# Pixora product requirements

Pixora is a TypeScript framework for building web games on PixiJS 8.23 or later within v8. PixiJS renders the game. Pixora gives the game a structure for state, objects, scenes, input, and UI.

## Audience

Michael's own games come first. Catfé Express, a café time-management game, is the first design reference. Its gameplay scene, HUD, and pause overlay are practical tests of the model. Other TypeScript game developers are the next audience. [Legacy product requirements](legacy/prd.md)

## MVP scope

- Start a PixiJS app and expose a logical viewport that responds to resize.
- Build scenes from game objects and ordinary PixiJS display objects. Give each scene and game object a clear lifetime.
- Bind object properties to signals. Run gameplay updates and tweens on the app ticker.
- Switch scenes with typed payloads and stack overlays for menus such as pause.
- Port typed events, keyboard input, touch gestures, a virtual gamepad, device motion, and a keyed asset registry.
- Position menus, HUDs, and overlays with an opt-in 2D layout API. Start with anchors and stacks, pending the [layout decision](adr/0004-layout-wrapper.md).
- Demonstrate a playable 2D scene with input-driven movement, a HUD that follows viewport resize, and a scene exit that releases its listeners and bindings.

## Non-goals

Pixora is a framework for organizing games. A full game engine, physics, collision resolution, and game-specific rules are out of scope. The API is independent of Angular and other UI frameworks. Games build their object trees directly. The MVP excludes declarative component trees, reconciliation, host types, islands, and CSS layout parity.

3D is a separate experimental proposal and outside the 2D MVP. [Optional 3D ADR](adr/0005-optional-3d.md)
