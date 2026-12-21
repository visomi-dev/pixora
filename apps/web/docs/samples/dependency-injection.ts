import { createApp, DestroyRef, inject, InjectionToken, Scene } from 'pixora';

const StartingLives = new InjectionToken<number>('Starting lives');

class Patrol {
  readonly startingLives = inject(StartingLives);
  readonly lifetime = new AbortController();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }
}

class Play extends Scene {
  readonly patrol = inject(Patrol);
}

export async function start(mount: HTMLElement) {
  const app = await createApp<{ play: undefined }>({
    mount,
    providers: [{ provide: StartingLives, useValue: 3 }],
  });

  app.scenes.register('play', Play, { providers: [Patrol] });

  await app.scenes.goTo('play');

  return app;
}
