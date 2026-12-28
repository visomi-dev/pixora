## 1.0.0-beta.2

This Pixora beta adds scrollable menus and lists to the UI toolkit.

### Features

- Use `ScrollList` for a clipped vertical list with inertial touch and mouse dragging, wheel scrolling, and keyboard and screen reader support. Buttons do not activate during a drag, and off-window buttons scroll into view on focus. ([48b041f](https://github.com/visomi-dev/pixora/commit/48b041f))
- Add items to `list.content` and place them with `list.layout.add(item, options)`. All items stay live, including those outside the window. Read `position` and `maxPosition` to draw a custom scroll indicator.

## 1.0.0-beta.1

The second Pixora beta adds phone safe areas for HUDs, customizable panel and button art, and text that shrinks to fit.

### Upgrade notes

- Games that extend `Panel` or `Button`, or define objects on either base, must rename existing inputs named `art`, `hoverArt`, `pressedArt`, `disabledArt`, `icon`, or `iconSize` before upgrading.
- Games that extend `Label` or `Button`, or define objects on either base, must rename an existing input named `minFontSize` before upgrading.
- Code that builds its own `Viewport` object, including test doubles, must supply the `safeArea` signal.

### Features

- Keep HUDs inside phone safe areas with `layout.root(host, { bounds: 'safe-area' })` or read the logical rectangle from `Viewport.safeArea`. The default root still uses the full viewport. ([48a1ba1](https://github.com/visomi-dev/pixora/commit/48a1ba1))
- Inject `RenderRequest` in scenes, game objects, or services to request a redraw after changing PixiJS objects directly. ([7736102](https://github.com/visomi-dev/pixora/commit/7736102))
- Keep game keyboard input active when a button has focus with `createApp({ mount, shareButtonKeys: true })`. Enter (including NumpadEnter), Space, and Tab keep their native behavior. ([5024efa](https://github.com/visomi-dev/pixora/commit/5024efa))
- Use nine-slice backgrounds on `Panel` and `Button`. Buttons can use different art for each state and show an icon beside the label or on its own. ([052da3f](https://github.com/visomi-dev/pixora/commit/052da3f))
- Set `minFontSize` on `Label` or `Button` to shrink text to fit. ([9429671](https://github.com/visomi-dev/pixora/commit/9429671))

### Fixes

- Fixed a bug in `1.0.0-beta.0` where a `Button` or `Panel` outside a layout did not redraw in an idle scene after a hover, press, or input change. ([d6eeeb6](https://github.com/visomi-dev/pixora/commit/d6eeeb6))

## 1.0.0-beta.0

The first Pixora beta reports interrupted drags and adds an ESLint preset and a coding agent skill.

### Behavior change

- When upgrading from `1.0.0-alpha.1`, check that your `onDrag` handlers clear drag state on both `end` and `cancel`. Input resets and disposal could silently interrupt a drag in alpha.1. Pixora now sends one `cancel` with the last sample for each interrupted drag, including when a modal takes input or the object is destroyed. ([7a0ad61](https://github.com/visomi-dev/pixora/commit/7a0ad61))

### Features

- Use the recommended flat config from `pixora/eslint` to check your game's layout, file names, imports, and update hooks. ESLint 9 or 10 is an optional peer dependency. ([272594e](https://github.com/visomi-dev/pixora/commit/272594e))
- Copy the bundled `skills/pixora` directory into your project's skills folder to give Claude Code or Codex guidance and examples for building Pixora games that match your installed version. ([9f5fa50](https://github.com/visomi-dev/pixora/commit/9f5fa50))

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
