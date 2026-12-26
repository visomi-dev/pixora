# Lantern Harbor

Protect a harbor through three waves of drifting glass lanterns. Lanterns that cross the tide line cost a life. Pink lanterns split into shards, and amber lanterns drop sparks. The best score lasts until the page reloads.

## Run

From the repository root, run `pnpm nx serve web-lantern-harbor` and open `/play/` on the local URL printed by Vite. Run `pnpm nx build web-lantern-harbor` to write the production site to `dist/apps/web/lantern-harbor/`. The gateway serves this build at [pixora.visomi.dev/play/](https://pixora.visomi.dev/play/). Set `LANTERN_HARBOR_BASE_PATH` for a different Vite base during development or a standalone build. The docs build uses the separate `web-lantern-harbor:build-embedded` target for its iframe.

Run `pnpm nx e2e web-lantern-harbor-e2e` to build the game and play all three waves from the menu through victory and back, using desktop keyboard and phone touch input. This coverage runs in Chromium and WebKit when both browser projects are enabled. Both projects come from the [Nx web application generator](../../../docs/development.md#project-generators).

| Input    | Controls                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Keyboard | Arrow keys or A/D to steer, Space to fire, Esc or P to pause. Enter activates the main menu action, and I opens instructions from the menu. |
| Mouse    | Click menu and pause buttons.                                                                                                               |
| Touch    | Steer with the stick on the left and hold FIRE on the right, or drag in the playfield to steer and fire together. Tap Pause to stop.        |

## Pixora in the game

- [Game state](src/app/patrol/game-state.ts) uses signals for position, score, lives, and wave number. A computed value classifies the outcome. [Game setup](src/app/game.ts) gives each patrol its own injected state service and typed EventBus. The play scene uses the bus to create and dispose body graphics and show hit effects.
- [Play](src/app/patrol/play-scene.ts) adds scoped game objects, reads keyboard, `VirtualJoystick`, and `VirtualButton` signals, and runs substepped movement and circle collisions. [Drag controls](src/app/patrol/flight-controls.ts) and the Pixora buttons use scoped pointer bindings.
- [Scene navigation](src/app/harbor/navigation.ts) opens the pause scene modally. Play stays visible while its updates and tweens are suspended. [Menu and debrief scenes](src/app/menu/menu-scenes.ts) demonstrate an animated ship and typed result payloads.
- [Harbor scene preparation](src/app/harbor/harbor-scene.ts) loads the harbor image and Orbitron font through AssetRegistry. [Browser setup](src/main.ts) displays the registry's progress, manages canvas focus, and pauses on window blur or tab hiding.
- The fit viewport uses a 420 × 740 design size. The HUD, pause overlay, and menus use viewport layout roots with anchors, stacks, and pixel snapping. The playfield uses logical game coordinates. The [Orbitron license](public/fonts/LICENSE) ships with the font. The game uses original procedural artwork and is silent.
