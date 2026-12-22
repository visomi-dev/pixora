import { expect, it } from 'vitest';

import { beamFloorAngle, harborLayout } from '../src/scenes/harbor-art';

it.each([
  [360, 740, 538, 470],
  [390, 844, 554, 485],
  [360, 1070, 842, 755],
])('keeps foreground art below measured copy in a %i × %i harbor', (width, height, copyBottom, buttonsBottom) => {
  const scene = harborLayout(width, height, copyBottom, buttonsBottom);

  expect(scene.safeY).toBe(copyBottom);
  expect(scene.spawnY).toBeGreaterThan(scene.safeY);
  expect(scene.tide).toBeGreaterThan(scene.spawnY);
  expect(scene.moonY - scene.moonR * 0.8).toBeGreaterThan(buttonsBottom);
  expect(scene.shipY - 22 * 1.45).toBeGreaterThan(copyBottom);
});

it.each([0.56, 0.8])('keeps the lighthouse beam below the copy at scale %s', (scale) => {
  const copyBottom = 554;
  const scene = harborLayout(390, 844, copyBottom, 485);
  const origin = scene.horizon + 6 - 92 * scale;
  const minimumAngle = beamFloorAngle(origin, scale, scene.safeY);
  const farUpperCorner = origin + scale * (430 * Math.sin(minimumAngle) - 46 * Math.cos(minimumAngle));

  expect(farUpperCorner).toBeCloseTo(copyBottom);
  expect(origin - 3 * scale).toBeGreaterThan(copyBottom);
});
