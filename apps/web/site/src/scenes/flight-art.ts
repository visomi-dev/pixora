import { FillGradient, type Graphics } from 'pixi.js';

export const glass = 0x91dafa;
export const pink = 0xf3a9e0;
export const amber = 0xffc97e;
export const mint = 0x88ead2;
export const ink = 0xeafaf6;

export const glowColors = { glass, pink, amber };

export function halo(color: number, alpha: number, innerFraction = 0): FillGradient {
  const outerRadius = 0.5;

  return new FillGradient({
    type: 'radial',
    innerRadius: innerFraction * outerRadius,
    outerRadius,
    colorStops: [
      { offset: 0, color: [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, alpha] },
      { offset: 1, color: [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, 0] },
    ],
  });
}

// These silhouettes come from Lantern Harbor's flight art. Puerto uses its own lighting and colors.
export function drawShip(g: Graphics): void {
  g.poly([-23, 12, -18, 0, -9, -4, 0, -22, 9, -4, 18, 0, 23, 12, 8, 9, 0, 14, -8, 9])
    .fill(0x1d5a69)
    .stroke({ color: mint, width: 1.7, join: 'round' });
  g.poly([0, -13, 6, 1, 0, 5, -6, 1]).fill(ink);
}

export function drawLantern(g: Graphics, color: number): void {
  g.poly([0, -20, 15, -9, 15, 8, 0, 19, -15, 8, -15, -9])
    .fill({ color, alpha: 0.3 })
    .stroke({ color, width: 1.7, join: 'round' });
  g.poly([0, -20, 6.5, -9, 6.5, 8, 0, 19, -6.5, 8, -6.5, -9]).stroke({
    color,
    width: 0.9,
    alpha: 0.7,
  });
  g.circle(0, 0, 4.6).fill(color).circle(0, 0, 2.1).fill(0xffffff);
}
