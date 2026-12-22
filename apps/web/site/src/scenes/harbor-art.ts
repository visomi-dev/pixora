import { FillGradient, type Graphics } from 'pixi.js';

import { halo } from './flight-art';

const beamLength = 430;
const beamHalfWidth = 46;

const ridges = [
  [0.4, 0.62, 0.5, 0.86, 0.7, 1, 0.62, 0.7, 0.4, 0.55, 0.95, 0.78, 0.9, 0.6],
  [0.5, 0.75, 0.55, 0.9, 0.72, 0.4, 0.62, 0.5, 0.3, 0.66, 0.5, 0.85, 0.6, 0.4],
  [0.2, 0.5, 0.8, 0.5, 0.7, 0.3, 0.2, 0.35, 0.2, 0.3, 0.55, 0.7, 0.5, 0.65],
];

export function harborLayout(width: number, height: number, copyBottom: number, buttonsBottom: number) {
  const wide = width > 900;
  const horizon = wide ? height * 0.72 : Math.max(height * 0.77, copyBottom + 73);
  const shipY = height - (wide ? 74 : 104);
  const moonR = wide ? Math.min(height * 0.15, 130) : 46;
  const spawnY = wide ? -40 : Math.max(copyBottom + 26, height * 0.65);

  return {
    width,
    height,
    wide,
    horizon,
    shipY,
    moonR,
    spawnY,
    safeY: wide ? 0 : copyBottom,
    tide: wide ? height * 0.84 : Math.min(shipY + 12, Math.max(height * 0.84, spawnY + 26)),
    moonX: width * (wide ? 0.75 : 0.78),
    moonY: wide ? height * 0.3 : Math.max(height * 0.665, buttonsBottom + moonR * 2.17),
  };
}

export function beamFloorAngle(origin: number, scale: number, safeY: number): number {
  // The far upper corner is the limiting point as the beam tilts upward.
  const radius = Math.hypot(beamLength, beamHalfWidth);
  const rise = Math.max(-1, Math.min(1, (safeY - origin) / (scale * radius)));

  return Math.atan2(beamHalfWidth, beamLength) + Math.asin(rise);
}

export function harborPaint() {
  const sky = new FillGradient({
    colorStops: [
      { offset: 0, color: '#050d1a' },
      { offset: 0.6, color: '#10294a' },
      { offset: 1, color: '#2b5a78' },
    ],
  });
  const water = new FillGradient({
    colorStops: [
      { offset: 0, color: '#2c6072' },
      { offset: 0.4, color: '#17404f' },
      { offset: 1, color: '#071827' },
    ],
  });
  const moon = new FillGradient({
    colorStops: [
      { offset: 0, color: '#ffe9bd' },
      { offset: 1, color: '#f5bd72' },
    ],
  });
  const moonHalo = halo(0xffd696, 0.5, 0.8 / 2.7);
  const beam = new FillGradient({
    end: { x: 1, y: 0 },
    colorStops: [
      { offset: 0, color: 'rgba(255, 222, 160, .5)' },
      { offset: 1, color: 'rgba(255, 222, 160, 0)' },
    ],
  });

  return {
    sky(g: Graphics, { width, horizon }: ReturnType<typeof harborLayout>) {
      g.rect(0, 0, width, horizon + 1).fill(sky);
    },
    landscape(g: Graphics, layout: ReturnType<typeof harborLayout>) {
      const { width, height, horizon, wide, moonX, moonY, moonR } = layout;
      const spread = moonR * 2.7;

      g.rect(moonX - spread, moonY - spread, spread * 2, spread * 2).fill(moonHalo);
      g.circle(moonX, moonY, moonR).fill(moon);
      for (let i = 0; i < 5; i++) {
        const offset = moonR * (0.1 + i * 0.19);
        const thickness = moonR * 0.022 * (i + 1);
        const top = Math.asin(offset / moonR);
        const bottom = Math.asin((offset + thickness) / moonR);

        g.moveTo(moonX + moonR * Math.cos(top), moonY + offset)
          .arc(moonX, moonY, moonR, top, bottom)
          .lineTo(moonX - moonR * Math.cos(bottom), moonY + offset + thickness)
          .arc(moonX, moonY, moonR, Math.PI - bottom, Math.PI - top)
          .closePath()
          .fill(0xc98f58);
      }
      const heights = [wide ? 0.17 : 0.12, 0.105, 0.055];
      const colors = [0x2a5870, 0x1a4055, 0x10303f];

      ridges.forEach((points, ridge) => {
        g.poly([
          0,
          horizon,
          ...points.flatMap((y, i) => [(width * i) / (points.length - 1), horizon - y * height * heights[ridge]]),
          width,
          horizon,
        ]).fill(colors[ridge]);
      });
      g.rect(0, horizon, width, height - horizon).fill(water);
    },
    beam(g: Graphics) {
      g.poly([0, -3, beamLength, -beamHalfWidth, beamLength, beamHalfWidth, 0, 3]).fill(beam);
    },
    destroy() {
      for (const gradient of [sky, water, moon, moonHalo, beam]) {
        gradient.destroy();
      }
    },
  };
}

export function placeLighthouse(
  { side, beam, tower }: { side: number; beam: Graphics; tower: Graphics },
  view: ReturnType<typeof harborLayout>,
): number {
  const left = side === 1;
  const leftPosition = view.wide ? 0.5 : 0.05;
  const x = view.width * (left ? leftPosition : 0.95);
  const y = view.horizon + 6;
  const leftScale = view.wide ? 0.6 : 0.7;
  const scale = (view.wide ? 1.15 : 0.8) * (left ? leftScale : 1);

  tower.position.set(x, y);
  tower.scale.set(side * scale, scale);
  beam.position.set(x, y - 92 * scale);
  beam.scale.set(side * scale, scale);

  return view.wide ? -Infinity : beamFloorAngle(beam.y, scale, view.safeY);
}

export function drawLighthouse(g: Graphics): void {
  g.poly([-140, 18, -120, -12, -60, -20, 30, -18, 70, 2, 150, 18]).fill(0x071c2b);
  g.rect(-70, -48, 52, 34).poly([-76, -46, -44, -66, -12, -46]).fill(0x071c2b);
  g.poly([-13, -16, -8, -84, 8, -84, 13, -16]).fill(0x123a4e);
  g.poly([-11, -38, -9.6, -56, 9.6, -56, 11, -38]).fill(0xe8f4ee);
  g.rect(-12, -88, 24, 5).fill(0x071c2b);
  g.rect(-7, -100, 14, 12).fill(0xffd993);
  g.poly([-11, -100, 0, -111, 11, -100]).fill(0x071c2b);
  g.rect(-60, -38, 9, 9).rect(-42, -38, 9, 9).fill(0xffc97e);
}

export function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;

    return seed / 2147483647;
  };
}
