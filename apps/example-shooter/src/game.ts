import { type App, createApp, createEventBus, DestroyRef, EventBus } from 'pixora';

import { GameState, type PlayEvents } from './game-state.js';
import { Navigation, type Screens } from './navigation.js';
import { GameOverScene, InstructionsScene, MenuScene, PauseScene, VictoryScene } from './scenes/menu-scenes.js';
import { PlayScene } from './scenes/play-scene.js';
import { assets, BestScore, HEIGHT, TouchControls, WIDTH } from './settings.js';

export async function createGame(mount: HTMLElement, touch: boolean): Promise<App<Screens>> {
  const app = await createApp<Screens>({
    mount,
    assets,
    viewport: { mode: 'fit', width: WIDTH, height: HEIGHT },
    renderer: { background: 0x070f1c, antialias: true, preference: 'webgl' },
    providers: [BestScore, Navigation, { provide: TouchControls, useValue: touch }],
  });

  app.scenes.register('menu', MenuScene);
  app.scenes.register('instructions', InstructionsScene);
  app.scenes.register('play', PlayScene, {
    providers: [GameState, { provide: EventBus, useFactory: createEventBus<PlayEvents>, deps: [DestroyRef] }],
  });
  app.scenes.register('pause', PauseScene);
  app.scenes.register('gameOver', GameOverScene);
  app.scenes.register('victory', VictoryScene);

  return app;
}
