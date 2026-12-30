# Pixora Workbench

Workbench uses the Odin library to demonstrate graphics and nested masks, blend modes, filters, row layout, a scroll list of buttons, gestures, a virtual gamepad, spritesheet loading and unloading, and sound. Use the menu to open a screen and Back to menu to return.

The scroll list responds to the wheel, a vertical drag, and navigation keys. Tab moves through its buttons and brings the focused row into view. The gesture screen displays the last gesture and the gamepad shows the stick position and fire state. The assets screen loads and unloads two frames from an embedded synthetic image.

The Sound screen plays a short 640 Hz Vorbis tone or loops a 220 Hz WAV tone. Both are synthetic sine waves. Use the controls to stop playback, mute it, cycle the master volume, or pause it under a modal and resume from the same position. The browser status announces playback results.

Use the pinned toolchain and platform dependencies described in the [Lantern Harbor README](../lantern-harbor/README.md).

```sh
pnpm nx run native-workbench:odin-build
python3 -m http.server 15175 --bind 127.0.0.1 --directory dist/apps/native
```

Open [Workbench in the browser](http://127.0.0.1:15175/workbench/).

```sh
pnpm nx run native-workbench:odin-build-linux
./dist/apps/native/workbench-linux/workbench
```

The Linux smoke target checks startup, a menu pixel, and a clean shutdown. The Playwright target builds the browser app and exercises rendering, focus, scrolling, gestures, the gamepad, asset lifetimes, and audible signal through the browser audio graph.

```sh
pnpm nx run native-workbench:odin-smoke-linux
pnpm nx run native-workbench-e2e:e2e
```

## Windows

On Windows x64 with the pinned Odin SDK and MSVC, run `pnpm nx run native-workbench:odin-build-windows` from Git Bash to package the app in `dist/apps/native/workbench-windows/`. The CI artifact `pixora-odin-windows` contains the app when selected and the smoke test uses software OpenGL and dummy audio, so hardware GPUs, speakers, and real display scaling need manual verification.

## Android

Download `workbench-debug.apk` from the CI artifact `pixora-odin-android`. It supports Android 10 and newer
and opens in landscape. System Back dismisses the sound dialog or returns from a demo to the menu. From the menu,
Back closes the activity. The x86_64 emulator checks that the Sound demo survives an ordinary resume and that
a recreated activity starts at the menu. Verify 60 fps, real speakers and vendor GPU drivers on a phone.
