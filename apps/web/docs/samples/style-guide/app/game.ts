// src/app/game.ts
import { createApp } from 'pixora';

import { PatrolScene, RefillDelay } from './patrol/patrol-scene';

export async function startGame(mount: HTMLElement) {
  const app = await createApp<{ patrol: undefined }>({ mount });

  try {
    app.scenes.register('patrol', PatrolScene, {
      providers: [{ provide: RefillDelay, useValue: 1_000 }],
    });

    await app.scenes.goTo('patrol');

    return app;
  } catch (error) {
    app.destroy();

    throw error;
  }
}
