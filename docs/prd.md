# Pixora product requirements

Pixora is a TypeScript framework for building web games on PixiJS 8.23 or later within v8. PixiJS renders the game. Pixora gives the game a structure for state, objects, scenes, input, and UI.

## Audience

Pixora first serves Michael's games. It also serves TypeScript developers building web games. [Legacy product requirements](legacy/prd.md)

## MVP scope

- Start a PixiJS app and expose a logical viewport that responds to resize.
- Build scenes from game objects and ordinary PixiJS display objects. Give each scene and game object a clear lifetime.
- Declare object inputs and state with signals. Apply display changes on the app ticker alongside gameplay updates and tweens.
- Inject shared and scene-scoped services into game objects.
- Switch scenes with typed payloads and stack overlays for menus such as pause.
- Port typed events, keyboard input, touch gestures, a virtual gamepad, device motion, and a keyed asset registry.
- Position menus, HUDs, and overlays with an opt-in 2D layout API. Start with anchors and stacks, pending the [layout decision](adr/0004-layout-wrapper.md).

## Reference game

The example shooter is a simple, original game in the fixed-shooter genre. VIS-255 will choose its working title. It will have its own name, characters, and art.

The example shooter demonstrates every 2D MVP feature. It uses class-based game objects, signal inputs and state, dependency injection, and scene transitions with a pause overlay. It shows keyboard and touch input, an on-screen virtual gamepad, and device motion where supported. It uses typed events, keyed assets, and tweens. Its menus and HUD are the layout and visual acceptance fixtures. Resize the viewport to check placement. Exit gameplay to check that scene listeners and bindings are released. See [ADR 0004](adr/0004-layout-wrapper.md).

## Non-goals

Pixora is a framework for organizing games. A full game engine, physics, collision resolution, and game-specific rules are out of scope. The API is independent of Angular and other UI frameworks. Games build their object trees directly. The MVP excludes declarative component trees, reconciliation, host types, islands, and CSS layout parity.

3D is a separate experimental proposal and outside the 2D MVP. [Optional 3D ADR](adr/0005-optional-3d.md)
