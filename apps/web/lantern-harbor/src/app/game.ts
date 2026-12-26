import { type App, createApp, createEventBus, DestroyRef, EventBus } from 'pixora';

import { GameState, type PlayEvents } from './patrol/game-state';
import { Navigation, type Screens } from './harbor/navigation';
import { GameOverScene, InstructionsScene, MenuScene, PauseScene, VictoryScene } from './menu/menu-scenes';
import { PlayScene } from './patrol/play-scene';
import { assets, BestScore, HEIGHT, TouchControls, WIDTH } from './shared/settings';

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
