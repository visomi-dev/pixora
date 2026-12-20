import { inject, SceneManager, signal } from 'pixora';

export type Results = { score: number; wave: number };

export type Screens = {
  menu: undefined;
  instructions: undefined;
  play: undefined;
  pause: undefined;
  gameOver: Results;
  victory: Results;
};

export class Navigation {
  private readonly scenes = inject<SceneManager<Screens>>(SceneManager);

  private pending = false;

  readonly error = signal('');

  go(...args: Parameters<SceneManager<Screens>['goTo']>): Promise<void> {
    return this.change(() => this.scenes.goTo(...args));
  }

  pause(): Promise<void> {
    if (this.scenes.stack.value.at(-1) === 'play') {
      return this.change(() => this.scenes.push('pause', undefined, { modal: true }));
    }

    return Promise.resolve();
  }

  resume(): Promise<void> {
    return this.change(() => this.scenes.pop());
  }

  private async change(transition: () => Promise<void>): Promise<void> {
    if (this.pending || this.error.value) {
      return;
    }

    this.pending = true;

    try {
      await transition();
    } catch (error) {
      this.error.value = 'The harbor could not open. Reload to try again.';
      console.error(error);
    } finally {
      this.pending = false;
    }
  }
}
