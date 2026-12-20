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
- Support typed events, keyboard input, touch gestures, a virtual gamepad, device motion, and a keyed asset registry.
- Position menus, HUDs, and overlays with an opt-in 2D layout API. Start with anchors and stacks in a Pixora-owned wrapper. [Layout decision](adr/0004-layout-wrapper.md)

## Reference game

Lantern Harbor is Pixora's playable [reference game](../apps/example-shooter/), an original fixed shooter.

The game uses class-based game objects, signal inputs and state, dependency injection, and scene transitions with a pause overlay. It demonstrates keyboard and touch controls, an on-screen virtual gamepad, typed events, keyed assets, and tweens.

The menus and HUD use explicit coordinates until the layout API (VIS-254) is available. The gameplay HUD will be the first layout and visual acceptance fixture, followed by the pause overlay and main menu. Resize the viewport to check placement. Exit gameplay to check that scene listeners and bindings are released. See [ADR 0004](adr/0004-layout-wrapper.md).

## Non-goals

Pixora is a framework for organizing games. A full game engine, physics, collision resolution, and game-specific rules are out of scope. The API is independent of Angular and other UI frameworks. Games build their object trees directly. The MVP excludes declarative component trees, reconciliation, host types, islands, and CSS layout parity.

The experimental `pixora/3d` entry is outside the 2D MVP and still to be implemented. [Optional 3D ADR](adr/0005-optional-3d.md)
