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

type Shortcut = 'menu' | 'instructions' | 'play' | 'pause' | 'resume';

const shortcuts: Record<keyof Screens, Partial<Record<string, Shortcut>>> = {
  menu: { Enter: 'play', KeyI: 'instructions' },
  instructions: { Enter: 'menu', Escape: 'menu' },
  play: { Escape: 'pause', KeyP: 'pause' },
  pause: { Enter: 'resume', Escape: 'resume', KeyP: 'resume' },
  gameOver: { Enter: 'play', Escape: 'menu' },
  victory: { Enter: 'menu', Escape: 'menu' },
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

  shortcut(code: string): void {
    const screen = this.scenes.stack.value.at(-1);

    const action = screen && shortcuts[screen][code];

    switch (action) {
      case 'pause':
        void this.pause();
        break;
      case 'resume':
        void this.resume();
        break;
      case 'play':
      case 'menu':
      case 'instructions':
        void this.go(action);
        break;
      case undefined:
        break;
    }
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
