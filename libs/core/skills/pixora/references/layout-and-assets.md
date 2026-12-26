# Layout and assets

Read this when building responsive UI, loading art, or animating entry.

- Inject `Layout` during construction. In `onInit`, create a root with `layout.root(host)` and register existing direct children with `root.add(object, options)`. Use anchors for HUD corners and rows or columns for groups of controls. Give percentage sizes a resolved parent size on that axis. [Layout and UI](https://pixora.visomi.dev/docs/guides/layout/#choose-how-siblings-are-placed)
- Use the default viewport resize mode to follow the mount. Choose `viewport: { mode: 'fit', width, height }` for fixed logical bounds. Check touch targets and text at the resulting scale. [First game](https://pixora.visomi.dev/docs/guides/first-game/#follow-the-frame)
- Pass an asset manifest to `createApp({ assets })`. Capture the scene's `AssetRegistry` during setup. In `onPrepare(signal)`, await `load(key, signal)` or `loadBundle(bundle, signal)` before reading the retained asset with `get`. Use the app's registry for assets that need to outlive a scene. Let the registry release retained assets. [Assets and tweens](https://pixora.visomi.dev/docs/guides/assets-and-tweens/#load-assets-before-entry)
- Start an entry `tween` in `onEnter` and pass the owning scope when calling it from a hook. Tweens run in active frame time, so leave them out of preparation work that the scene awaits. [Animate in active frame time](https://pixora.visomi.dev/docs/guides/assets-and-tweens/#animate-in-active-frame-time)
