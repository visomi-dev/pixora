import { Button, defineScene, inject, Label, Layout, onInit } from 'pixora';

export const Menu = defineScene((host) => {
  const layout = inject(Layout);

  onInit(() => {
    const root = layout.root(host, { direction: 'column', padding: 16, gap: 12 });

    const title = host.add(Label, {
      inputs: { text: 'Einstellungen für Fortgeschrittene', style: { fontSize: 30 }, minFontSize: 14 },
    });

    root.add(title, { width: '100%', height: 46 });

    const button = host.add(Button, {
      inputs: {
        label: 'Änderungen übernehmen',
        textStyle: { fill: 0xffffff, fontSize: 20 },
        minFontSize: 11,
        onTap: () => undefined,
      },
    });

    root.add(button, { width: '100%' });
  });
});
