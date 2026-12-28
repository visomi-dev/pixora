import { Button, defineScene, Label, onInit, ScrollList, signal } from 'pixora';

export const Menu = defineScene((host) => {
  const selection = signal('Choose a stop');

  onInit(() => {
    host.add(Label, {
      inputs: {
        x: 12,
        y: 8,
        text: selection,
        style: { fill: 0xffffff, fontSize: 20 },
      },
    });

    const stops = host.add(ScrollList, {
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
        inputs: { label: name, onTap: () => (selection.value = `Selected: ${name}`) },
      });

      stops.layout.add(item, { width: '100%', height: 56 });
    }
  });
});
