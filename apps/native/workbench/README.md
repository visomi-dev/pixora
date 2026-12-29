# Pixora Workbench

Workbench uses the Odin library to demonstrate graphics and nested masks, blend modes, filters, row layout, a scroll list of buttons, gestures, a virtual gamepad, and spritesheet loading and unloading. Use the menu to open a screen and Back to menu to return.

The scroll list responds to the wheel, a vertical drag, and navigation keys. Tab moves through its buttons and brings the focused row into view. The gesture screen displays the last gesture and the gamepad shows the stick position and fire state. The assets screen loads and unloads two frames from an embedded synthetic image.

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

The Linux smoke target checks startup, a menu pixel, and a clean shutdown. The Playwright target builds the browser app and exercises rendering, focus, scrolling, gestures, the gamepad, and asset lifetimes.

```sh
pnpm nx run native-workbench:odin-smoke-linux
pnpm nx run native-workbench-e2e:e2e
```
