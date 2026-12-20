import { type AssetManifest, AssetRegistry, inject, Scene, signal, SpriteObject, tween } from 'pixora';

export const manifest = {
  textures: { pilot: '/art/pilot.png' },
  bundles: { play: ['pilot'] },
} as const satisfies AssetManifest;

export class Play extends Scene {
  readonly assets = inject<AssetRegistry<typeof manifest>>(AssetRegistry);
  readonly pilotX = signal(24);

  override async onPrepare(abort: AbortSignal): Promise<void> {
    await this.assets.loadBundle('play', abort);

    this.add(SpriteObject, {
      inputs: { texture: this.assets.get('pilot'), x: this.pilotX, y: 80 },
    });
  }

  override onEnter(): void {
    tween(this.pilotX, { to: 160, durationMs: 300, easing: 'ease-out' }, this.scope);
  }
}
