import { computed, GraphicsObject, inject, Input, Scene, signal, tween } from 'pixora';

import { drawBody, drawShip } from '../flight-art.js';
import { Navigation, type Results } from '../navigation.js';
import { HEIGHT, TITLE, WIDTH } from '../settings.js';
import { AMBER, Button, INK, label, LINE, MINT, MUTED, PANEL } from '../ui.js';

import { HarborScene } from './harbor-scene.js';

export class MenuScene extends HarborScene {
  private readonly shipY = signal(335);

  override onEnter(): void {
    tween(
      this.shipY,
      [
        { to: 322, durationMs: 550, easing: 'ease-out' },
        { to: 333, durationMs: 600, easing: 'ease-in-out' },
      ],
      this.scope,
    );
  }

  protected override compose(): void {
    this.add(GraphicsObject, {
      inputs: {
        draw: (g) => {
          g.rect(0, 0, WIDTH, 205).fill({ color: 0x081320, alpha: 0.38 });
          g.roundRect(26, 455, 368, 212, 17).fill({ color: 0x0a1b29, alpha: 0.94 }).stroke({ color: LINE, width: 1 });
          g.moveTo(42, 91).lineTo(126, 91).moveTo(294, 91).lineTo(378, 91).stroke({ color: LINE, width: 1 });
          g.circle(210, 335, 52).stroke({ color: MINT, width: 1, alpha: 0.38 });
          g.circle(210, 335, 72).stroke({ color: MINT, width: 1, alpha: 0.16 });
          g.moveTo(129, 335)
            .lineTo(169, 335)
            .moveTo(251, 335)
            .lineTo(291, 335)
            .stroke({ color: MINT, width: 1, alpha: 0.42 });
        },
      },
    });
    label(this, { text: 'A PIXORA GAME', x: 210, y: 91, size: 11, align: 'center', color: MINT });
    label(this, { text: TITLE, x: 210, y: 137, size: 34, align: 'center' });
    label(this, {
      text: 'Keep the glass above the tide line.',
      x: 210,
      y: 185,
      size: 17,
      align: 'center',
      face: 'body',
      color: MUTED,
    });
    this.add(GraphicsObject, { inputs: { x: 210, y: this.shipY, scale: 1.55, draw: drawShip } });
    this.add(Button, {
      inputs: { x: 210, y: 499, primary: true, caption: 'Start patrol', action: () => void this.nav.go('play') },
    });
    this.add(Button, {
      inputs: { x: 210, y: 566, caption: 'How to play', action: () => void this.nav.go('instructions') },
    });
    label(this, {
      text: computed(() => `BEST  ${this.best.value.value.toString().padStart(4, '0')}`),
      x: 210,
      y: 630,
      align: 'center',
      color: AMBER,
      size: 12,
    });
    this.keyboard.onDown((code) => {
      if (code === 'Enter') {
        void this.nav.go('play');
      } else if (code === 'KeyI') {
        void this.nav.go('instructions');
      }
    }, this.scope);
  }
}

export class InstructionsScene extends HarborScene {
  protected override compose(): void {
    this.add(GraphicsObject, {
      inputs: { draw: (g) => g.roundRect(23, 54, 374, 632, 18).fill(0x0d2231).stroke({ color: LINE, width: 1 }) },
    });
    label(this, { text: 'How to play', x: 210, y: 108, size: 30, align: 'center' });
    label(this, {
      text: 'Protect the harbor through three waves.',
      x: 210,
      y: 158,
      size: 16,
      align: 'center',
      face: 'body',
      color: MUTED,
    });

    this.add(GraphicsObject, { inputs: { x: 70, y: 225, draw: (g) => drawBody(g, 'lantern') } });
    this.add(GraphicsObject, { inputs: { x: 70, y: 286, draw: (g) => drawBody(g, 'splitter') } });
    this.add(GraphicsObject, { inputs: { x: 70, y: 347, draw: (g) => drawBody(g, 'ember') } });
    label(this, {
      text: 'Any glass that crosses the tide line\ncosts a life. Shoot it first.',
      x: 109,
      y: 225,
      size: 15,
      face: 'body',
    });
    label(this, {
      text: 'Pink glass splits into two shards.\nClear both before they drift past.',
      x: 109,
      y: 286,
      size: 15,
      face: 'body',
    });
    label(this, {
      text: 'Amber glass drops sparks.\nDodge them or shoot them down.',
      x: 109,
      y: 347,
      size: 15,
      face: 'body',
    });

    this.add(GraphicsObject, {
      inputs: { draw: (g) => g.moveTo(48, 399).lineTo(372, 399).stroke({ color: LINE, width: 1 }) },
    });
    label(this, { text: 'KEYBOARD', x: 49, y: 432, size: 11, color: MINT });
    label(this, {
      text: '← → or A / D to steer. Space to fire.\nEsc or P to pause.',
      x: 49,
      y: 466,
      size: 15,
      face: 'body',
    });
    label(this, { text: 'TOUCH', x: 49, y: 514, size: 11, color: MINT });
    label(this, {
      text: 'Use the stick and hold a button to fire,\nor drag in the water to steer and fire.',
      x: 49,
      y: 550,
      size: 15,
      face: 'body',
    });
    this.add(Button, {
      inputs: { x: 210, y: 627, primary: true, caption: 'Back to menu', action: () => void this.nav.go('menu') },
    });
    this.keyboard.onDown((code) => {
      if (code === 'Escape' || code === 'Enter') {
        void this.nav.go('menu');
      }
    }, this.scope);
  }
}

export class PauseScene extends Scene {
  private readonly nav = inject(Navigation);
  private readonly keyboard = inject(Input).keyboard;

  override onInit(): void {
    this.add(GraphicsObject, {
      inputs: {
        draw: (g) =>
          g
            .rect(0, 0, WIDTH, HEIGHT)
            .fill({ color: 0x060e17, alpha: 0.76 })
            .roundRect(32, 228, 356, 282, 18)
            .fill(PANEL)
            .stroke({ color: LINE, width: 1 }),
      },
    });
    label(this, { text: 'Patrol paused', x: 210, y: 291, size: 27, align: 'center' });
    label(this, {
      text: 'The harbor can wait.',
      x: 210,
      y: 331,
      face: 'body',
      size: 16,
      align: 'center',
      color: MUTED,
    });
    this.add(Button, {
      inputs: {
        x: 210,
        y: 398,
        width: 286,
        primary: true,
        caption: 'Resume patrol',
        action: () => void this.nav.resume(),
      },
    });
    this.add(Button, {
      inputs: { x: 210, y: 466, width: 286, caption: 'Return to menu', action: () => void this.nav.go('menu') },
    });
    this.keyboard.onDown((code) => {
      if (code === 'Escape' || code === 'KeyP' || code === 'Enter') {
        void this.nav.resume();
      }
    }, this.scope);
  }
}

abstract class DebriefScene extends HarborScene<Results> {
  protected abstract readonly won: boolean;

  protected override compose(): void {
    const color = this.won ? MINT : AMBER;

    this.add(GraphicsObject, {
      inputs: {
        draw: (g) =>
          g
            .roundRect(26, 102, 368, 536, 18)
            .fill({ color: 0x0b1e2d, alpha: 0.96 })
            .stroke({ color: LINE, width: 1 })
            .moveTo(55, 357)
            .lineTo(365, 357)
            .moveTo(55, 427)
            .lineTo(365, 427)
            .stroke({ color: LINE, width: 1 }),
      },
    });
    label(this, {
      text: this.won ? 'PATROL COMPLETE' : 'PATROL ENDED',
      x: 210,
      y: 149,
      size: 11,
      color,
      align: 'center',
    });
    this.add(GraphicsObject, {
      inputs: { x: 210, y: 205, scale: 1.15, draw: this.won ? drawShip : (g) => drawBody(g, 'ember') },
    });
    label(this, { text: this.won ? 'Harbor secured' : 'Lights out', x: 210, y: 270, size: 30, align: 'center' });
    label(this, {
      text: this.won ? 'All three waves are behind you.' : `Your patrol ended in wave ${this.payload.wave}.`,
      x: 210,
      y: 312,
      size: 16,
      align: 'center',
      face: 'body',
      color: MUTED,
    });
    label(this, { text: 'SCORE', x: 62, y: 382, size: 10, color: MUTED });
    label(this, { text: String(this.payload.score), x: 62, y: 405, size: 18, color: INK });
    label(this, { text: 'BEST', x: 358, y: 382, size: 10, color: MUTED, align: 'right' });
    label(this, { text: String(this.best.value.value), x: 358, y: 405, size: 18, color, align: 'right' });

    this.add(Button, {
      inputs: {
        x: 210,
        y: 488,
        primary: true,
        caption: this.won ? 'Back to menu' : 'Retry patrol',
        action: () => this.confirm(),
      },
    });
    this.add(Button, {
      inputs: {
        x: 210,
        y: 555,
        caption: this.won ? 'Play again' : 'Back to menu',
        action: () => void this.nav.go(this.won ? 'play' : 'menu'),
      },
    });
    this.keyboard.onDown((code) => {
      if (code === 'Enter') {
        this.confirm();
      } else if (code === 'Escape') {
        void this.nav.go('menu');
      }
    }, this.scope);
  }

  private confirm(): void {
    void this.nav.go(this.won ? 'menu' : 'play');
  }
}

export class GameOverScene extends DebriefScene {
  protected override readonly won = false;
}

export class VictoryScene extends DebriefScene {
  protected override readonly won = true;
}
