---
title: Style guide
description: Organize a Pixora game and keep its state, display, and resources easy to follow.
order: 3
---

## Follow project conventions

When a rule differs from an established convention in your project, keep the project consistent. The one-file samples in these docs put the code for one idea in view. Use the structure below when that code grows into a game. Use the [ESLint preset](../eslint/) to check these conventions as you work.

Install the [agent skill](../agent-skill/) to give Claude Code or Codex these conventions when it works on your game.

## Naming

### Use kebab-case

Separate words in file names with hyphens so paths follow a predictable pattern.

- **Prefer** `patrol-scene.ts`
- **Avoid** `PatrolScene.ts`

### Keep tests beside source

Add `.spec` before the extension and put the test beside its source. For example, `fuel.ts` and `fuel.spec.ts` stay together when you move the fuel rules.

### Name files for their contents

Name the primary concept so readers can find it without opening the file.

- **Prefer** `fuel-cost.ts` for the rules that price a trip.
- **Avoid** generic names such as `utils.ts`, `helpers.ts`, and `common.ts`.

## Project structure

### Keep game code in src

All game code lives in `src/`. This gives readers one place to look for game code and keeps it separate from tools and configuration.

### Keep main focused on startup

`src/main.ts` only starts the game. Find the mount, call the composition function, and report startup failure. A short entry makes it easy to see how the page starts. Extra HTML pages may each have their own entry file in `src/`. A page stylesheet can sit beside its entry.

```ts include=style-guide/main

```

### Compose the app

Use `src/app/game.ts` to call `createApp`, set up providers, and register scenes. Keep this wiring together so you can see how the game fits. It is the only loose module in `src/app/`, with its optional `game.spec.ts` beside it.

```ts include=style-guide/app/game

```

### Group files by game area

Put every other app file in a folder in `src/app/` named for an area of the game. This keeps code that changes together close by.

- **Prefer** `harbor/`, `patrol/`, `shop/`, `guests/`, or `sound/`.
- **Avoid** grouping app files by type in `scenes/`, `objects/`, `components/`, `services/`, or `utils/`.

### Import from area roots

Files directly inside an area are what other areas may import. Import by file name. Subfolders are private, including those in `shared/`. This lets an area reorganize its internals without changing its callers. An `index.ts` barrel is optional.

### Share only across areas

`src/app/shared/` only holds code that several areas use, and it never imports from an area. Keep area-specific code with its owner so shared code can be used independently.

### Keep one concept per file

Keep a concept and the types or helpers that serve it together. Give a new concept its own file so each file has a clear reason to change.

```text
src/
├── main.ts
└── app/
    ├── game.ts
    ├── game.spec.ts
    ├── harbor/
    │   └── harbor-scene.ts
    ├── patrol/
    │   ├── patrol-scene.ts
    │   ├── fuel.ts
    │   ├── fuel.spec.ts
    │   └── hud/
    │       └── fuel-gauge.ts
    └── shared/
        └── format-time.ts
```

Both harbor and patrol can import `shared/format-time.ts`. The harbor can import `patrol/fuel.ts`. The patrol HUD stays private to patrol.

## State and display

### Import from Pixora

Import Pixora APIs and PixiJS names from `pixora`, which re-exports the PixiJS package entry. Keep `pixi.js` installed as a peer and import PixiJS subpaths such as `pixi.js/unsafe-eval` directly.

### Separate rules from drawing

Keep rules such as fuel cost or hit detection in plain functions and signal state. Let objects draw the results. This makes the rules testable without a canvas and lets the art change independently.

```ts include=style-guide/app/patrol/fuel

```

The gauge reads the rule and displays the result.

```ts include=style-guide/app/patrol/hud/fuel-gauge forms

```

### Store state in signals

Use `signal` for changing state that other code reads, such as health or the current wave. Update it where the game handles the action so readers can trace when the state changes.

### Derive values with computed

Use `computed` for a value you can calculate from state. It tracks its inputs and stays current as they change.

**Prefer** a label derived from the score.

```ts include=style-score

```

**Avoid** a second writable signal initialized from the score. It can fall out of sync as the score changes.

```ts include=style-score-avoid

```

### Expose read-only signals

Where practical, keep the writable signal private and expose a `ReadonlySignal`. Give callers a named action such as `awardPoints()` so changes go through the code that owns the rules.

### Use effects for external side effects

Use `effect` only to synchronize with something outside Pixora, such as the page DOM or local storage. Create it during construction or inside a live `scope.run()` so it stops with its owner.

### Bind inputs

Pass values or signals through `add(..., { inputs })` for supported properties. Pixora applies bound changes before it draws and releases bindings with the object.

**Prefer** binding the button's label to a computed value.

```ts include=style-score-button forms

```

**Avoid** copying the label into PixiJS text by hand on every score change.

### Keep objects and scenes small

Use a small object for one actor or control and a scene to assemble a screen. Both functions (`defineObject`, `defineScene`) and classes work in the same game. Use the form that fits the project. A class is useful when you need inheritance. Small definitions keep it clear where behavior belongs. See [Game objects](../objects/) and [Scenes and overlays](../scenes-and-overlays/) for both forms.

## Lifetimes and services

### Use lifecycle hooks

Use `onInit` to read connected inputs and add children. Use `onEnter` for work that starts when the scene becomes visible. Matching the hook to the work keeps setup, preparation, and play in order.

### Give resources an owner

Give every subscription, listener, and timer an owning scope so it ends when the object, scene, or app goes away. Pass the scope to Pixora subscriptions that accept one. Register other cleanups with `scope.onDestroy`, such as removing a DOM listener or calling `clearInterval`.

The patrol scene reads its refill delay during construction. If the player leaves before the refill, the scene cancels its timer.

```ts include=style-guide/app/patrol/patrol-scene forms

```

### Inject during construction

Call `inject` in synchronous function setup, a class field, or a constructor. Keep the result in a closure or field for hooks and async work, where the construction context has ended.

### Scope providers to their lifetime

Put app-wide services in `createApp({ providers })`. Put per-scene services in the options to `app.scenes.register`. Each scene entry gets its own provider scope and can fall back to app services, so a new round can start with fresh state.

## Input and events

### Use Pixora input

Use `inject(Input)` for keyboard and gestures and `injectPointer()` during object construction for taps and drags on its display. Both follow scene input routing, so an overlay can take control.

### Send messages with EventBus

Use a typed `EventBus` for a message such as “shot fired” that reaches current subscribers. Keep lasting state such as ammo in a signal so a new subscriber can read the current value.

### Use accessible buttons

Use `Button` for in-game controls that players activate. Pointer taps, keyboard activation, and assistive technology reach the same `onTap`. Supply `accessibleName` when the visible label is an icon or needs more context.

## Assets, layout, and rendering

### Load assets before entry

Load scene assets in `onPrepare` and pass its abort signal to `load` or `loadBundle`. Pixora waits before showing the scene, and disposal cancels the pending load request.

### Let registries own assets

Load through the scene's `AssetRegistry` for resources it owns. Use the app's registry for resources that must survive scene changes. The registry retains loaded assets until its scope ends, and Pixora releases a shared resource after the last registry releases it.

### Lay out UI with Layout

Use `Layout` anchors and stacks for HUDs and menus. This keeps placement responsive to the viewport and content without hand-computing positions. See [Layout and UI](../layout/).

### Keep on-demand rendering

Keep the default render mode so Pixora can skip unchanged frames. Reserve `render: 'always'` for content that changes independently and needs a draw every tick, such as a video texture.

### Request draws for direct changes

Call `app.requestRender()` after a direct PixiJS change outside an update or tween. Pixora can then draw the change even when no binding has requested a frame.

```ts include=request-render

```

### Skip empty update hooks

Add `onUpdate` only for work that needs active frame time. An active update hook requests a draw each tick even when its body does nothing.
