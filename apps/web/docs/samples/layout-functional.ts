import { Button, computed, defineScene, inject, Label, Layout, onInit, Panel, signal } from 'pixora';

export const Hud = defineScene((host) => {
  const layout = inject(Layout);

  const score = signal(0);
  const margin = signal({ x: -16, y: 16 });

  onInit(() => {
    const root = layout.root(host, { bounds: 'viewport', snap: true });
    const panel = host.add(Panel, { inputs: { fill: 0x142133, padding: 12 } });
    const card = root.add(panel, {
      width: '50%',
      anchor: { x: 'end' },
      offset: margin,
      direction: 'column',
      gap: 8,
    });

    card.add(
      panel.add(Label, {
        inputs: {
          text: computed(() => `Score: ${score.value}`),
          style: { fill: 0xffffff, fontSize: 18 },
        },
      }),
      { width: '100%' },
    );
    card.add(
      panel.add(Button, {
        inputs: { label: 'Add point', onTap: () => score.value++ },
      }),
      { width: '100%' },
    );
  });
});
