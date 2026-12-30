# Lantern Harbor in Odin

This experimental port includes the start menu, instructions, three-wave patrol, pause menu, and game-over and victory debriefs. It uses Pixora's Odin drawing layer and runs in a browser with WebGL 2 and on Linux, Windows and Android. The best score starts at zero and lasts while the game is open.

Build from the workspace root with Odin `dev-2026-12a` on your path.

## Development

```sh
NX_DAEMON=false pnpm nx run-many -t odin-check odin-lint odin-test odin-build odin-build-linux
```

This runs compiler checks, formatting and lint, and headless AddressSanitizer tests for the Odin projects, plus the browser and Linux builds. The app's `odin-test` target exercises the simulation. The shared `odin:odin-test` target covers desktop input mappings, including touch IDs, resize fitting, and keyboard shortcuts. Put `odinfmt` from OLS `dev-2026-12` on your path for `odin-lint`. The browser and Linux builds depend on `odin-check`, which checks native simulation, WebAssembly, and the Linux and Windows desktop packages. The required CI Odin job runs formatting, lint, tests, and the WebAssembly build for selected projects, plus the Linux smoke test when Nx selects this app.

The app store holds the current screen and best score. Scene builders receive their scopes, assets, and state as parameters. The play scene keeps positions in plain values and reads them during frame assembly. The HUD, buttons, and tweens use signals.

## Browser

The browser build needs `wasm-ld` from your system's `lld` package.

```sh
NX_DAEMON=false pnpm nx run native-lantern-harbor:odin-build
python3 -m http.server --bind 127.0.0.1 --directory dist/apps/native/lantern-harbor
```

Open [the local patrol](http://127.0.0.1:8000/). The output can also be served from a subfolder.

The Playwright target builds WebAssembly and serves it at `/lantern-harbor/` using Python's static file server. The CI matrix runs Chromium and WebKit. It covers loading, keyboard navigation and accessible button bounds and focus, first wave and pause, game over and retry, touch controls in both orientations, and a three-wave victory with each input method.

```sh
NX_DAEMON=false pnpm nx run native-lantern-harbor-e2e:e2e
```

To run a local Chromium check using the system browser and software WebGL, set the executable path and pass the Playwright options through Nx.

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium NX_DAEMON=false \
  pnpm nx run native-lantern-harbor-e2e:e2e -- --project=chromium --workers=1 --trace off
```

## Linux

The x86-64 build requires the SDL 3 development library (`libsdl3-dev`, verified with 3.2.10) and a graphics driver that supports 4× MSAA with OpenGL ES 3.0 or desktop OpenGL 3.3.

```sh
NX_DAEMON=false pnpm nx run native-lantern-harbor:odin-build-linux
./dist/apps/native/lantern-harbor-linux/lantern-harbor
```

The executable embeds its fonts and background. It opens a resizable window and pauses the patrol when the window loses focus, is hidden, or is minimized.

Run the Linux smoke test with `xvfb-run`, `xauth`, `xwininfo` from `x11-utils`, ImageMagick, and Mesa's software OpenGL driver available. The target builds the executable, launches it under Xvfb with dummy audio, checks a pixel on the start menu, and requires exit status zero after SIGTERM.

```sh
NX_DAEMON=false pnpm nx run native-lantern-harbor:odin-smoke-linux
```

## Controls

- Use Left and Right or A and D to steer. Press or hold Space to fire.
- On touch, use the stick and FIRE together, or drag in the field to steer and fire.
- From the menu, press Enter to start or I for instructions. Press Enter or Esc in the instructions to go back.
- Press Esc or P, or select Pause, to pause. Press Enter, Esc, or P to resume, or select Return to menu to leave the patrol.
- On game over, press Enter to retry or Esc to go back to the menu. On victory, press Enter or Esc to go back to the menu, or select Play again.

The port uses embedded Inter 400 for body text and Inter 700 for the bold FIRE label.

## Windows

On Windows x64 with the pinned Odin SDK and MSVC, run `pnpm nx run native-lantern-harbor:odin-build-windows` from Git Bash to package the app in `dist/apps/native/lantern-harbor-windows/`. The CI artifact `pixora-odin-windows` contains the app when selected and the smoke test uses software OpenGL and dummy audio, so hardware GPUs, speakers, and real display scaling need manual verification.

## Android

Download `lantern-harbor-debug.apk` from the CI artifact `pixora-odin-android`. It supports Android 10 and newer
and opens in portrait with touch controls. System Back follows Escape during play, including pausing and resuming
the patrol. Leaving the app pauses the patrol. Returning shows the pause menu while the activity survives.
If Android recreates the activity, the game opens at the start menu. From that menu, Back closes the activity.
CI smoke tests these paths on x86_64. Verify 60 fps and vendor GPU behavior on a phone. Lantern Harbor has no sound.
