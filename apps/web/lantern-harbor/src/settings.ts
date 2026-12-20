import { type AssetManifest, InjectionToken, signal } from 'pixora';

export const TITLE = 'Lantern Harbor';
export const WIDTH = 420;
export const HEIGHT = 740;
export const FONT = 'Orbitron';
export const SHIP_Y = 592;
export const BREACH_Y = 552;
export const STARTING_LIVES = 3;

export const assets = {
  textures: { harbor: new URL('./art/harbor.png', import.meta.url).href },
  fonts: {
    orbitron: {
      src: `${import.meta.env.BASE_URL}fonts/orbitron-latin-wght-normal.woff2`,
      data: { family: FONT, weights: ['600', '800'] },
    },
  },
  bundles: { harbor: ['harbor', 'orbitron'] },
} as const satisfies AssetManifest;

export const TouchControls = new InjectionToken<boolean>('Touch controls');

export class BestScore {
  readonly value = signal(0);
}
