import type { Sound } from '@pixi/sound';
import { asset, AssetRegistry, inject, injectPointer, Scene } from 'pixora';
import { injectSound, provideSound, type SoundPlayer } from 'pixora/sound';

export const manifest: { assets: { laser: ReturnType<typeof asset<Sound>> } } = {
  assets: { laser: asset<Sound>('/laser.mp3') },
};
export const providers = provideSound({ effectsVolume: 0.7 });

export class Play extends Scene {
  readonly assets: AssetRegistry<typeof manifest> = inject<AssetRegistry<typeof manifest>>(AssetRegistry);
  readonly player: SoundPlayer = injectSound();
  readonly pointer = injectPointer();

  override async onPrepare(signal: AbortSignal): Promise<void> {
    await this.assets.load('laser', signal);
  }

  override onInit(): void {
    this.display.hitArea = { contains: () => true };
    this.pointer.onTap(() => this.player.play(this.assets.get('laser')), this.scope);
  }
}
