import 'pixi.js/unsafe-eval';

import { Button, ContainerObject, createApp, GraphicsObject, inject, Input, Scene, signal } from 'pixora';

const mount = document.querySelector<HTMLElement>('#fixture')!;
const otherMount = document.querySelector<HTMLElement>('#other')!;
const label = signal('Update');
const disabled = signal(true);
const visible = signal(true);
const app = await createApp<{ base: undefined }>({
  mount,
  viewport: { mode: 'fit', width: 400, height: 200 },
  renderer: { preference: 'webgl' },
});
const other = await createApp<{ other: undefined; custom: undefined }>({
  mount: otherMount,
  renderer: { preference: 'webgl' },
});
let taps = 0;
let shots = 0;

class Base extends Scene {
  private readonly keyboard = inject(Input).keyboard;

  override onInit(): void {
    const panel = this.add(ContainerObject, { inputs: { visible } });

    panel.add(Button, {
      inputs: { x: 20, y: 20, width: 120, height: 40, label, onTap: () => taps++ },
    });
    panel.add(Button, {
      inputs: {
        x: 20,
        y: 90,
        label: '×',
        accessibleName: 'Close panel',
        disabled,
        onTap: () => taps++,
      },
    });
    this.keyboard.onDown((code) => {
      if (code === 'Space') {
        shots++;
      }
    }, this.scope);
  }
}

class Other extends Scene {
  override onInit(): void {
    this.add(Button, { inputs: { label: 'Other app', onTap: () => taps++ } });
  }
}

class CustomPixi extends Scene {
  override onInit(): void {
    const object = this.add(GraphicsObject, {
      inputs: { x: 250, draw: (graphic) => graphic.rect(0, 0, 50, 50).fill('red') },
    });

    Object.assign(object.display, {
      accessible: true,
      accessibleHint: 'Pixi display',
      accessiblePointerEvents: 'none',
    });
  }
}

app.scenes.register('base', Base);
other.scenes.register('other', Other);
other.scenes.register('custom', CustomPixi);

await app.scenes.goTo('base');

await other.scenes.goTo('other');

app.pixi.canvas.setAttribute('aria-label', 'Fixture canvas');
app.pixi.canvas.style.width = '300px';
app.pixi.canvas.style.height = '195px';
app.pixi.canvas.focus({ preventScroll: true });

const controls = {
  rename: () => {
    label.value = 'Updated';
  },
  enable: () => {
    disabled.value = false;
  },
  hide: () => {
    visible.value = false;
  },
  show: () => {
    visible.value = true;
  },
  taps: () => taps,
  shots: () => shots,
  destroy: app.destroy,
  openPixiDisplay: async () => {
    await other.scenes.push('custom');

    other.pixi.renderer.accessibility.setAccessibilityEnabled(true);
  },
};

declare global {
  var buttonFixture: typeof controls;
}

window.buttonFixture = controls;
