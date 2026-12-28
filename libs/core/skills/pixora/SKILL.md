---
name: pixora
description: Build, extend, or debug a web game that uses Pixora. Use when setting up a Pixora game, designing scenes and game objects, or wiring signals, player input, layout, assets, and cleanup.
---

# Build a Pixora game

Use this skill for games using Pixora or when the user asks to start one. Skip it for plain PixiJS projects and projects using another game framework.

## Workflow

1. Check the installed Pixora version, its public types, and the project's existing entry points, tooling, and conventions. Use the installed API when the online docs cover a newer release. [Docs index](https://pixora.visomi.dev/docs/llms.txt) · [API reference](https://pixora.visomi.dev/docs/api/)
2. Plan the game areas, scenes, and state each area owns. Identify the actions shared by keyboard, pointer, and touch controls.
3. Write and test plain rules for things like scoring, movement, or collisions. Keep rendering and input handling out of those rules.
4. Build small objects for actors and controls. Assemble them in scenes, bind state to inputs, and assign resources an owner.
5. Wire the app, providers, and scene registrations in one composition module. Keep the browser entry responsible for finding the mount, starting the app, and reporting startup failure.
6. Verify through the project's normal checks and in the browser.

## Install and mount

For a new project, install both packages. Keep the existing package manager and compatible versions in an established project.

```sh
npm install pixora@next pixi.js@^8.24.0
```

Use an ES module build or dev server that resolves package imports. Put a mount such as `<div id="game"></div>` in the page and give it a measurable height, for example `#game { width: 100%; height: min(60vh, 24rem); }`. Start the game with that element and call `app.destroy()` when removing it. [Installation](https://pixora.visomi.dev/docs/guides/installation/) · [First game](https://pixora.visomi.dev/docs/guides/first-game/#set-up-a-small-browser-entry)

Import Pixora and PixiJS names from `pixora`. Keep `pixi.js` installed as a peer and import PixiJS subpaths such as `pixi.js/unsafe-eval` directly.

## Structure by game area

```text
src/
  main.ts
  app/
    game.ts
    play/
      play-scene.ts
      score-control.ts
      scoring.ts
      scoring.spec.ts
```

Use kebab-case file names and colocate tests. Keep an area's objects, scenes, and rules together. Import from another area's root files, and keep its subfolders private. Put code used by several areas in `shared/`, with no imports back into the areas. Follow established project conventions. [Style guide](https://pixora.visomi.dev/docs/guides/style-guide/#project-structure)

## Compose objects and scenes

Use `defineObject` for reusable components and `defineScene` to assemble screens. [Game objects and inputs](references/objects.md) shows function and class forms, including input declarations and how to pass inputs from a scene.

This game awards one point per active second. In `main.ts`, look up the mount with `document.getElementById('game')`, handle a missing mount, and call `startGame(mount)` with a startup error handler.

```ts
import { Button, createApp, defineScene, GraphicsObject, inject, onInit, onUpdate, SceneManager, signal } from 'pixora';

type GameOverPayload = { score: number };
type GameScenes = { play: undefined; pause: undefined; 'game-over': GameOverPayload };

function reportTransitionError(error: unknown): void {
  console.error('Scene transition failed', error);
}

const Play = defineScene((host) => {
  const scenes = inject<SceneManager<GameScenes>>(SceneManager);
  const elapsedMs = signal(0);

  function pause(): void {
    void scenes.push('pause', undefined, { modal: true }).catch(reportTransitionError);
  }

  function finish(): void {
    const score = Math.floor(elapsedMs.value / 1000);
    void scenes.goTo('game-over', { score }).catch(reportTransitionError);
  }

  onUpdate((deltaMs) => {
    elapsedMs.value += deltaMs;
  });

  onInit(() => {
    host.add(GraphicsObject, {
      inputs: {
        x: 16,
        y: 16,
        draw: (graphics) => {
          const progress = (elapsedMs.value % 1000) / 1000;
          graphics.rect(0, 0, progress * 160, 8).fill(0x69d2a0);
        },
      },
    });
    host.add(Button, { inputs: { x: 16, y: 32, label: 'Pause', onTap: pause } });
    host.add(Button, { inputs: { x: 16, y: 84, label: 'Finish', onTap: finish } });
  });
});

const Pause = defineScene((host) => {
  const scenes = inject<SceneManager<GameScenes>>(SceneManager);
  const resume = () => void scenes.pop().catch(reportTransitionError);
  onInit(() => {
    host.add(Button, { inputs: { x: 16, y: 136, label: 'Resume', onTap: resume } });
  });
});

const GameOver = defineScene<GameOverPayload>((host) => {
  const scenes = inject<SceneManager<GameScenes>>(SceneManager);
  const replay = () => void scenes.goTo('play').catch(reportTransitionError);
  onInit(() => {
    host.add(Button, { inputs: { x: 16, y: 16, label: `Score ${host.payload.score}. Replay`, onTap: replay } });
  });
});

export async function startGame(mount: HTMLElement) {
  const app = await createApp<GameScenes>({ mount });

  try {
    app.scenes.register('play', Play);
    app.scenes.register('pause', Pause);
    app.scenes.register('game-over', GameOver);
    await app.scenes.goTo('play');
    return app;
  } catch (error) {
    app.destroy();
    throw error;
  }
}
```

## Use the runtime conventions

Open a supporting reference when the task involves that topic.

- **Construction and inputs.** Capture dependencies during setup and read connected inputs in `onInit`. [Game objects and inputs](references/objects.md)
- **Scenes and drawing.** Use typed scene payloads for entry data. Keep state in `signal`, derive values with `computed`, and bind values or signals through `add(..., { inputs })`. Use `GraphicsObject.draw` for custom shapes. `onUpdate` receives the frame delta in milliseconds. [Scenes and rendering](references/scenes-and-rendering.md)
- **Player input.** Use `inject(Input).keyboard` and gestures for scene-wide input, `injectPointer()` for object interactions, and `Button` for accessible controls. See [Lifetimes and input](references/lifetimes-and-input.md) for canvas focus, drag samples, and resets.
- **Layout and assets.** Use `Layout` anchors and stacks for HUDs and menus and `ScrollList` for scrolling columns. Load scene assets through the scene's `AssetRegistry` in `onPrepare` and forward the abort signal. [Layout and assets](references/layout-and-assets.md)
- **Cleanup.** Give subscriptions, listeners, and timers an owning scope. Pass it to APIs that accept it and use `scope.onDestroy` for other cleanup. [Lifetimes and input](references/lifetimes-and-input.md)

## Verify

- Run the project's typecheck and tests for the plain rules. See [Tooling](references/tooling.md) for the TypeScript flat config using `pixora/eslint`.
- Run the game in a browser. Try its main interaction at phone size with touch or pointer input. Check that the mount has height, controls fit, and UI stays visible when resized.
- Tab through controls, check visible focus, and activate buttons with Enter or Space. Focus the canvas for game shortcuts. Exercise a scene change or restart and check the console for errors.
