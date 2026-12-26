## Unreleased

- In alpha.1, input resets and disposal could silently interrupt a drag. Now `onDrag` delivers one `cancel` with the last sample for each interrupted drag. Check that game handlers clear drag state on both `end` and `cancel`, including when a modal opens or the object is destroyed.

## 1.0.0-alpha.1

This alpha adds configurable on-screen controls, keyboard and screen reader support for buttons, and experimental audio.

### Features

- Configure `VirtualGamepad` with custom button names, labels, and colors, or position `VirtualJoystick` and `VirtualButton` independently with layout. The default gamepad still has four buttons. The type of `buttonsPressed.value` widens from `ReadonlySet<GamepadButton>` to `ReadonlySet<string>`. Update any annotations that expect the narrower set. ([5f3c452](https://github.com/visomi-dev/pixora/commit/5f3c452))
- `Button` adds a native HTML button with a focus ring and makes the canvas a Tab stop when the first button registers. Enter, Space, and screen reader activation call `onTap`. The accessible name defaults to `label` and can be overridden with `accessibleName`. Tab skips disabled buttons and reaches only the topmost modal's buttons within the game, then continues into the surrounding page. ([d1b5629](https://github.com/visomi-dev/pixora/commit/d1b5629), [83993bf](https://github.com/visomi-dev/pixora/commit/83993bf))
- Add the experimental `pixora/sound` entry for scene-aware playback scoped to game objects and an app mixer with reactive volume and mute controls. Keyboard button activation can unlock Web Audio. Install the new optional peer `@pixi/sound@^6.2.0` to use this entry. ([5720e37](https://github.com/visomi-dev/pixora/commit/5720e37), [507983f](https://github.com/visomi-dev/pixora/commit/507983f))

## 1.0.0-alpha.0

The first Pixora alpha provides game objects and signals for reactive state and inputs.

### Features

- Add the [reactive core](https://github.com/visomi-dev/pixora/commit/9c84837).
- Add [game objects with signal inputs and dependency injection](https://github.com/visomi-dev/pixora/commit/cf5a43f).
- Add [the app, viewport, and scene stack](https://github.com/visomi-dev/pixora/commit/c5d4473).
- Add [typed events and device input](https://github.com/visomi-dev/pixora/commit/fd54c4a).
- Add [scoped assets and tweens](https://github.com/visomi-dev/pixora/commit/8bdbc41).
- Add the experimental `pixora/3d` entry for signal-bound 3D objects, glTF assets, and projected 2D HUDs. The optional peer is `@pixi/3d@^0.2.0`.
- Requires PixiJS `^8.24.0`.
