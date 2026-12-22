import {
  type AssetManifest,
  AssetRegistry,
  defineScene,
  inject,
  onEnter,
  onPrepare,
  signal,
  SpriteObject,
  tween,
} from 'pixora';

export const manifest = {
  textures: { pilot: '/art/pilot.png' },
  bundles: { play: ['pilot'] },
} as const satisfies AssetManifest;

export const Play = defineScene((host) => {
  const assets = inject<AssetRegistry<typeof manifest>>(AssetRegistry);
  const pilotX = signal(24);

  onPrepare(async (abort: AbortSignal) => {
    await assets.loadBundle('play', abort);

    host.add(SpriteObject, {
      inputs: { texture: assets.get('pilot'), x: pilotX, y: 80 },
    });
  });

  onEnter(() => {
    tween(pilotX, { to: 160, durationMs: 300, easing: 'ease-out' }, host.scope);
  });
});
