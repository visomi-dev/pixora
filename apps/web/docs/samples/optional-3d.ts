import {
  asset,
  AssetRegistry,
  Button,
  createApp,
  defineObject,
  defineScene,
  inject,
  onInit,
  onPrepare,
  onUpdate,
  Scene,
  signal,
  TextObject,
} from 'pixora';
import { Camera3DObject, type GltfSource, Model3DObject, View3D } from 'pixora/3d';

export async function startBeacon(
  mount: HTMLElement,
  modelUrl: string,
  report: (message: string) => void,
  style: 'class' | 'function' = 'class',
) {
  const assets = { assets: { beacon: asset<GltfSource>(modelUrl) } };

  function setupBeacon(host: Scene) {
    const registry = inject<AssetRegistry<typeof assets>>(AssetRegistry);
    const beaconRotation = signal({ x: 0.16, y: 0, z: -0.12 });
    const paused = signal(false);
    const controlLabel = signal('Pause rotation');

    let picks = 0;
    const pick = () => {
      picks++;
      report(`Beacon picked ${picks} ${picks === 1 ? 'time' : 'times'}`);
    };

    class InteractiveBeacon extends Model3DObject {
      override onInit(): void {
        super.onInit();
        enablePicking(this);
      }
    }

    const InteractiveBeaconFn = defineObject(Model3DObject, (model) => {
      onInit(() => enablePicking(model));

      return {};
    });

    function enablePicking(beacon: Model3DObject): void {
      beacon.model.traverse((node) => {
        node.eventMode = 'static';
      });
      beacon.model.on('pointertap', pick);
      beacon.scope.onDestroy(() => beacon.model.off('pointertap', pick));
    }

    async function prepare(abort: AbortSignal): Promise<void> {
      const source = await registry.load('beacon', abort);
      const view = host.add(View3D, { inputs: { width: 720, height: 440 } });
      const camera = view.add(Camera3DObject, { inputs: { position: { x: 0, y: 0.1, z: 5 }, fov: 42 } });

      view.useCamera(camera);

      const beacon = view.add(style === 'class' ? InteractiveBeacon : InteractiveBeaconFn, {
        inputs: { source, rotation: beaconRotation },
      });

      const label = host.add(TextObject, {
        inputs: {
          text: 'SIGNAL BEACON',
          style: { fill: 0xfaf5e8, fontSize: 15, fontWeight: 'bold', letterSpacing: 3 },
        },
      });

      label.display.anchor.set(0.5, 1);
      view.anchor(label, () => beacon.display.toGlobal({ x: 0.75, y: 1.23, z: 0 }));

      host.add(Button, {
        inputs: {
          x: 24,
          y: 372,
          width: 174,
          height: 44,
          label: controlLabel,
          fill: 0x193545,
          onTap: () => {
            paused.value = !paused.value;
            controlLabel.value = paused.value ? 'Resume rotation' : 'Pause rotation';
            report(paused.value ? 'Rotation paused' : 'Rotation resumed');
          },
        },
      });
    }

    function update(dt: number): void {
      if (paused.value) {
        return;
      }

      const rotation = beaconRotation.value;

      beaconRotation.value = { ...rotation, y: rotation.y + dt * 0.001 };
    }

    return { prepare, update };
  }

  class Beacon extends Scene {
    private readonly behavior = setupBeacon(this);

    override onPrepare(abort: AbortSignal): Promise<void> {
      return this.behavior.prepare(abort);
    }

    override onUpdate(dt: number): void {
      this.behavior.update(dt);
    }
  }

  const BeaconFn = defineScene((host) => {
    const { prepare, update } = setupBeacon(host);

    onPrepare(prepare);
    onUpdate(update);
  });

  const app = await createApp<{ beacon: undefined }>({
    mount,
    assets,
    viewport: { mode: 'fit', width: 720, height: 440 },
    renderer: { background: 0x101d2a, antialias: true },
  });

  try {
    app.scenes.register('beacon', style === 'class' ? Beacon : BeaconFn);

    await app.scenes.goTo('beacon');

    return app;
  } catch (error) {
    app.destroy();

    throw error;
  }
}
