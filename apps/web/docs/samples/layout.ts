import { Button, computed, inject, Label, Layout, Panel, Scene, signal } from 'pixora';

export class Hud extends Scene {
  private readonly layout = inject(Layout);

  readonly score = signal(0);
  readonly margin = signal({ x: -16, y: 16 });

  override onInit(): void {
    const root = this.layout.root(this, { bounds: 'viewport', snap: true });
    const panel = this.add(Panel, { inputs: { fill: 0x142133, padding: 12 } });
    const card = root.add(panel, {
      width: '50%',
      anchor: { x: 'end' },
      offset: this.margin,
      direction: 'column',
      gap: 8,
    });

    card.add(
      panel.add(Label, {
        inputs: {
          text: computed(() => `Score: ${this.score.value}`),
          style: { fill: 0xffffff, fontSize: 18 },
        },
      }),
      { width: '100%' },
    );
    card.add(
      panel.add(Button, {
        inputs: { label: 'Add point', onTap: () => this.score.value++ },
      }),
      { width: '100%' },
    );
  }
}
