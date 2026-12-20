import { asset, AssetRegistry, Button, createApp, inject, Scene, signal, TextObject } from 'pixora';
import { Camera3DObject, type GltfSource, Model3DObject, View3D } from 'pixora/3d';

export async function startBeacon(mount: HTMLElement, modelUrl: string, report: (message: string) => void) {
  const assets = { assets: { beacon: asset<GltfSource>(modelUrl) } };

  class Beacon extends Scene {
    private readonly registry = inject<AssetRegistry<typeof assets>>(AssetRegistry);
    private readonly beaconRotation = signal({ x: 0.16, y: 0, z: -0.12 });
    private readonly paused = signal(false);
    private readonly controlLabel = signal('Pause rotation');

    private picks = 0;

    override async onPrepare(abort: AbortSignal): Promise<void> {
      const source = await this.registry.load('beacon', abort);
      const view = this.add(View3D, { inputs: { width: 720, height: 440 } });
      const camera = view.add(Camera3DObject, { inputs: { position: { x: 0, y: 0.1, z: 5 }, fov: 42 } });

      view.useCamera(camera);

      const beacon = view.add(Model3DObject, { inputs: { source, rotation: this.beaconRotation } });
      const pick = () => {
        this.picks++;
        report(`Beacon picked ${this.picks} ${this.picks === 1 ? 'time' : 'times'}`);
      };

      beacon.model.traverse((node) => {
        node.eventMode = 'static';
      });
      beacon.model.on('pointertap', pick);
      beacon.scope.onDestroy(() => beacon.model.off('pointertap', pick));

      const label = this.add(TextObject, {
        inputs: {
          text: 'SIGNAL BEACON',
          style: { fill: 0xfaf5e8, fontSize: 15, fontWeight: 'bold', letterSpacing: 3 },
        },
      });

      label.display.anchor.set(0.5, 1);
      view.anchor(label, () => beacon.display.toGlobal({ x: 0.75, y: 1.23, z: 0 }));

      this.add(Button, {
        inputs: {
          x: 24,
          y: 372,
          width: 174,
          height: 44,
          label: this.controlLabel,
          fill: 0x193545,
          onTap: () => {
            this.paused.value = !this.paused.value;
            this.controlLabel.value = this.paused.value ? 'Resume rotation' : 'Pause rotation';
            report(this.paused.value ? 'Rotation paused' : 'Rotation resumed');
          },
        },
      });
    }

    override onUpdate(dt: number): void {
      if (this.paused.value) {
        return;
      }

      const rotation = this.beaconRotation.value;

      this.beaconRotation.value = { ...rotation, y: rotation.y + dt * 0.001 };
    }
  }

  const app = await createApp<{ beacon: undefined }>({
    mount,
    assets,
    viewport: { mode: 'fit', width: 720, height: 440 },
    renderer: { background: 0x101d2a, antialias: true },
  });

  try {
    app.scenes.register('beacon', Beacon);

    await app.scenes.goTo('beacon');

    return app;
  } catch (error) {
    app.destroy();

    throw error;
  }
}
