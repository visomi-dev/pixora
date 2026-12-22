import {
  computed,
  ContainerObject,
  defineScene,
  GraphicsObject,
  inject,
  Input,
  Layout,
  onInit,
  Panel,
  signal,
  tween,
} from 'pixora';
import { FillGradient } from 'pixi.js';

import { drawBody, drawShip } from '../flight-art';
import { Navigation, type Results } from '../navigation';
import { HEIGHT, TITLE, WIDTH } from '../settings';
import { addButton, addLabel, AMBER, LINE, MINT, MUTED, PANEL } from '../ui';

import { HarborScene } from './harbor-scene';

const center = { x: 'center', y: 'center' } as const;
const centered = { x: 'center' } as const;
const outline = { color: LINE, width: 1 };

export class MenuScene extends HarborScene {
  private readonly layout = inject(Layout);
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
    const shadeHeight = 255;
    const shade = new FillGradient({
      textureSpace: 'local',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 'rgba(8, 19, 32, 0.38)' },
        { offset: 0.6, color: 'rgba(8, 19, 32, 0.38)' },
        { offset: 0.69, color: 'rgba(8, 19, 32, 0.33)' },
        { offset: 0.8, color: 'rgba(8, 19, 32, 0.19)' },
        { offset: 0.91, color: 'rgba(8, 19, 32, 0.04)' },
        { offset: 0.98, color: 'rgba(8, 19, 32, 0)' },
      ],
    });

    this.scope.onDestroy(() => shade.destroy());
    this.add(GraphicsObject, {
      inputs: {
        draw: (g) => {
          g.rect(0, 0, WIDTH, shadeHeight).fill(shade);
          g.moveTo(42, 91).lineTo(126, 91).moveTo(294, 91).lineTo(378, 91).stroke(outline);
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
    this.add(GraphicsObject, { inputs: { x: 210, y: this.shipY, scale: 1.55, draw: drawShip } });

    const root = this.layout.root(this, { snap: true });
    const title = this.add(ContainerObject);
    const header = root.add(title, {
      anchor: centered,
      offset: { y: 83 },
      direction: 'column',
      gap: 12,
      align: 'center',
    });

    addLabel(title, header, { text: 'A PIXORA GAME', size: 11, color: MINT });
    addLabel(title, header, { text: TITLE, size: 34 });
    addLabel(title, header, {
      text: 'Keep the glass above the tide line.',
      size: 17,
      face: 'body',
      color: MUTED,
    });

    const panel = this.add(Panel, {
      inputs: { fill: { color: 0x0a1b29, alpha: 0.94 }, stroke: outline, radius: 17, padding: { top: 18 } },
    });
    const actions = root.add(panel, {
      width: 368,
      height: 212,
      anchor: { x: 'center', y: 'end' },
      offset: { y: -73 },
      direction: 'column',
      align: 'center',
      gap: 15,
    });

    addButton(panel, actions, { primary: true, label: 'Start patrol', onTap: () => void this.nav.go('play') });
    addButton(panel, actions, { label: 'How to play', onTap: () => void this.nav.go('instructions') });
    addLabel(
      panel,
      actions,
      {
        text: computed(() => `BEST  ${this.best.value.value.toString().padStart(4, '0')}`),
        color: AMBER,
        size: 12,
      },
      { offset: { y: 15 } },
    );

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
  private readonly layout = inject(Layout);

  protected override compose(): void {
    const root = this.layout.root(this, { snap: true });
    const panel = this.add(Panel, {
      inputs: { fill: 0x0d2231, stroke: outline, radius: 18, padding: { left: 26, right: 26 } },
    });
    const card = root.add(panel, { width: 374, height: 632, anchor: center });

    addLabel(panel, card, { text: 'How to play', size: 30 }, { anchor: centered, offset: { y: 33 } });
    addLabel(
      panel,
      card,
      {
        text: 'Protect the harbor through three waves.',
        size: 16,
        face: 'body',
        color: MUTED,
      },
      { anchor: centered, offset: { y: 93 } },
    );

    const guide = panel.add(ContainerObject);
    const rows = card.add(guide, { width: '100%', direction: 'column', gap: 16, offset: { y: 150 } });
    const rules = [
      { kind: 'lantern', text: 'Any glass that crosses the tide line costs a life. Shoot it first.' },
      { kind: 'splitter', text: 'Pink glass splits into two shards. Clear both before they drift past.' },
      { kind: 'ember', text: 'Amber glass drops sparks. Dodge them or shoot them down.' },
    ] as const;

    for (const rule of rules) {
      const entry = guide.add(ContainerObject);
      const row = rows.add(entry, { width: '100%', height: 45, direction: 'row', align: 'center', gap: 18 });
      const icon = entry.add(ContainerObject);
      const tile = row.add(icon, { width: 42, height: '100%' });

      tile.add(icon.add(GraphicsObject, { inputs: { draw: (g) => drawBody(g, rule.kind) } }), { anchor: center });
      addLabel(entry, row, { text: rule.text, size: 15, face: 'body' }, { width: 260 });
    }

    card.add(
      panel.add(GraphicsObject, {
        inputs: { draw: (g) => g.rect(0, 0, 322, 1).fill(LINE) },
      }),
      { offset: { y: 345 } },
    );

    const controls = panel.add(ContainerObject);
    const keys = card.add(controls, { width: '100%', direction: 'column', gap: 5, offset: { y: 371 } });

    addLabel(controls, keys, { text: 'KEYBOARD', size: 11, color: MINT });
    addLabel(controls, keys, {
      text: '← → or A / D to steer. Space to fire.\nEsc or P to pause.',
      size: 15,
      face: 'body',
    });
    addLabel(controls, keys, { text: 'TOUCH', size: 11, color: MINT }, { offset: { y: 10 } });
    addLabel(
      controls,
      keys,
      {
        text: 'Use the stick and hold a button to fire,\nor drag in the water to steer and fire.',
        size: 15,
        face: 'body',
      },
      { width: '100%', offset: { y: 10 } },
    );
    addButton(
      panel,
      card,
      { primary: true, label: 'Back to menu', onTap: () => void this.nav.go('menu') },
      {
        anchor: { x: 'center', y: 'end' },
        offset: { y: -33 },
      },
    );

    this.keyboard.onDown((code) => {
      if (code === 'Escape' || code === 'Enter') {
        void this.nav.go('menu');
      }
    }, this.scope);
  }
}

export const PauseScene = defineScene((host) => {
  const layout = inject(Layout);
  const nav = inject(Navigation);
  const keyboard = inject(Input).keyboard;

  onInit(() => {
    host.add(GraphicsObject, {
      inputs: { draw: (g) => g.rect(0, 0, WIDTH, HEIGHT).fill({ color: 0x060e17, alpha: 0.76 }) },
    });

    const root = layout.root(host, { snap: true });
    const panel = host.add(Panel, {
      inputs: { fill: PANEL, stroke: outline, radius: 18, padding: { top: 42, bottom: 18 } },
    });
    const card = root.add(panel, { width: 356, height: 282, anchor: center });
    const actions = panel.add(ContainerObject);
    const buttons = card.add(actions, {
      anchor: { x: 'center', y: 'end' },
      direction: 'column',
      gap: 16,
      align: 'center',
    });

    addLabel(panel, card, { text: 'Patrol paused', size: 27 }, { anchor: centered });
    addLabel(
      panel,
      card,
      { text: 'The harbor can wait.', face: 'body', size: 16, color: MUTED },
      {
        anchor: centered,
        offset: { y: 49 },
      },
    );
    addButton(actions, buttons, {
      width: 286,
      primary: true,
      label: 'Resume patrol',
      onTap: () => void nav.resume(),
    });
    addButton(actions, buttons, { width: 286, label: 'Return to menu', onTap: () => void nav.go('menu') });

    keyboard.onDown((code) => {
      if (code === 'Escape' || code === 'KeyP' || code === 'Enter') {
        void nav.resume();
      }
    }, host.scope);
  });
});

abstract class DebriefScene extends HarborScene<Results> {
  private readonly layout = inject(Layout);

  protected abstract readonly won: boolean;

  protected override compose(): void {
    const color = this.won ? MINT : AMBER;
    const root = this.layout.root(this, { snap: true });
    const panel = this.add(Panel, {
      inputs: { fill: { color: 0x0b1e2d, alpha: 0.96 }, stroke: outline, radius: 18, padding: { top: 39, bottom: 57 } },
    });
    const card = root.add(panel, { width: 368, height: 536, anchor: center });

    addLabel(
      panel,
      card,
      { text: this.won ? 'PATROL COMPLETE' : 'PATROL ENDED', size: 11, color },
      { anchor: centered },
    );

    const icon = panel.add(ContainerObject);
    const art = card.add(icon, { width: 58, height: 54, anchor: centered, offset: { y: 36 } });

    art.add(
      icon.add(GraphicsObject, {
        inputs: { scale: 1.15, draw: this.won ? drawShip : (g) => drawBody(g, 'ember') },
      }),
      { anchor: center },
    );
    addLabel(
      panel,
      card,
      { text: this.won ? 'Harbor secured' : 'Lights out', size: 30 },
      {
        anchor: centered,
        offset: { y: 108 },
      },
    );
    addLabel(
      panel,
      card,
      {
        text: this.won ? 'All three waves are behind you.' : `Your patrol ended in wave ${this.payload.wave}.`,
        size: 16,
        face: 'body',
        color: MUTED,
      },
      { anchor: centered, offset: { y: 159 } },
    );

    const stats = panel.add(ContainerObject);
    const statsBox = card.add(stats, { anchor: centered, offset: { y: 216 }, width: 310, height: 70, padding: 7 });

    statsBox.add(
      stats.add(GraphicsObject, {
        inputs: { draw: (g) => g.rect(0, 0, 310, 1).fill(LINE).rect(0, 70, 310, 1).fill(LINE) },
      }),
      { offset: { x: -7, y: -7 } },
    );
    addLabel(stats, statsBox, { text: 'SCORE', size: 10, color: MUTED }, { offset: { y: 11 } });
    addLabel(stats, statsBox, { text: String(this.payload.score), size: 18 }, { offset: { y: 29 } });
    addLabel(stats, statsBox, { text: 'BEST', size: 10, color: MUTED }, { anchor: { x: 'end' }, offset: { y: 11 } });
    addLabel(
      stats,
      statsBox,
      { text: String(this.best.value.value), size: 18, color },
      {
        anchor: { x: 'end' },
        offset: { y: 29 },
      },
    );

    const actions = panel.add(ContainerObject);
    const buttons = card.add(actions, {
      anchor: { x: 'center', y: 'end' },
      direction: 'column',
      align: 'center',
      gap: 15,
    });

    addButton(actions, buttons, {
      primary: true,
      label: this.won ? 'Back to menu' : 'Retry patrol',
      onTap: () => this.confirm(),
    });
    addButton(actions, buttons, {
      label: this.won ? 'Play again' : 'Back to menu',
      onTap: () => void this.nav.go(this.won ? 'play' : 'menu'),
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
