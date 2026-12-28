import { Button, Label, Scene, ScrollList, signal } from 'pixora';

export class Menu extends Scene {
  readonly selection = signal('Choose a stop');

  override onInit(): void {
    this.add(Label, {
      inputs: {
        x: 12,
        y: 8,
        text: this.selection,
        style: { fill: 0xffffff, fontSize: 20 },
      },
    });

    const stops = this.add(ScrollList, {
      inputs: {
        x: 12,
        y: 36,
        width: 256,
        height: 172,
        fill: 0x0b1420,
        padding: 8,
        gap: 8,
        accessibleName: 'Harbor stops',
      },
    });

    const names = ['Lighthouse', 'Fish Market', 'Ferry Pier', 'Boat Yard', 'Sea Wall', 'Harbor Office'];

    for (const name of names) {
      const item = stops.content.add(Button, {
        inputs: { label: name, onTap: () => (this.selection.value = `Selected: ${name}`) },
      });

      stops.layout.add(item, { width: '100%', height: 56 });
    }
  }
}
