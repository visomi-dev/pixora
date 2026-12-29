# Lantern Harbor in Odin

This experimental port opens directly into a three-wave patrol. It uses Pixora's Odin drawing layer and runs in a browser with WebGL 2 or in a native Linux window.

Build from the workspace root with Odin `dev-2026-12a` on your path.

## Browser

The browser build needs `wasm-ld` from your system's `lld` package.

```sh
NX_DAEMON=false pnpm nx run native-lantern-harbor:odin-build
python3 -m http.server --bind 127.0.0.1 --directory dist/apps/native/lantern-harbor
```

Open [the local patrol](http://127.0.0.1:8000/). The output can also be served from a subfolder. The Odin test target runs the simulation and the scene headless with AddressSanitizer.

## Linux

The x86-64 build requires the SDL 3 development library (`libsdl3-dev`, verified with 3.2.10) and a graphics driver that supports 4× MSAA with OpenGL ES 3.0 or desktop OpenGL 3.3.

```sh
NX_DAEMON=false pnpm nx run native-lantern-harbor:odin-build-linux
./dist/apps/native/lantern-harbor-linux/lantern-harbor
```

The executable embeds its fonts and background. It opens a resizable window and pauses the patrol when the window loses focus, is hidden, or is minimized.

## Controls

- Use Left and Right or A and D to steer. Press or hold Space to fire.
- On touch, use the stick and FIRE together, or drag in the field to steer and fire.
- Press Esc or P, or select Pause, to pause. Press Enter on a card to resume or play again. The pause card also offers Restart patrol.

This slice omits the start and instructions scenes, full debriefs, and best-score tracking. It uses embedded Inter 400 for body text and Inter 700 for the bold FIRE label.
