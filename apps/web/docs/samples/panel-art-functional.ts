import { Button, defineScene, onInit, Panel, Texture } from 'pixora';

function makeTextures() {
  const frame = document.createElement('canvas');

  frame.width = frame.height = 24;
  const paint = frame.getContext('2d')!;

  paint.fillStyle = '#49a999';
  paint.fillRect(0, 0, 24, 24);
  paint.fillStyle = '#173b42';
  paint.fillRect(4, 4, 16, 16);

  const mark = document.createElement('canvas');

  mark.width = mark.height = 12;
  const ink = mark.getContext('2d')!;

  ink.fillStyle = '#fff';
  ink.fillRect(5, 1, 2, 10);
  ink.fillRect(1, 5, 10, 2);

  return { frame: Texture.from(frame), icon: Texture.from(mark) };
}

export const Menu = defineScene((host) => {
  onInit(() => {
    const { frame, icon } = makeTextures();
    const art = { texture: frame, slice: 6 };

    host.scope.onDestroy(() => {
      frame.destroy(true);
      icon.destroy(true);
    });

    const panel = host.add(Panel, { inputs: { art, width: 220, height: 80 } });

    panel.add(Button, {
      inputs: { label: '', accessibleName: 'Add point', icon, art, width: 48, x: 16, y: 18, onTap: () => undefined },
    });
  });
});
