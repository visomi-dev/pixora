import type { Sound } from '@pixi/sound';
import { asset, AssetRegistry, defineScene, inject, injectPointer, onInit, onPrepare } from 'pixora';
import { injectSound, provideSound } from 'pixora/sound';

export const manifest: { assets: { laser: ReturnType<typeof asset<Sound>> } } = {
  assets: { laser: asset<Sound>('/laser.mp3') },
};
export const providers = provideSound({ effectsVolume: 0.7 });

export const Play = defineScene((host) => {
  const assets = inject<AssetRegistry<typeof manifest>>(AssetRegistry);
  const player = injectSound();
  const pointer = injectPointer();

  onPrepare(async (signal) => {
    await assets.load('laser', signal);
  });

  onInit(() => {
    host.display.hitArea = { contains: () => true };
    pointer.onTap(() => player.play(assets.get('laser')), host.scope);
  });
});
