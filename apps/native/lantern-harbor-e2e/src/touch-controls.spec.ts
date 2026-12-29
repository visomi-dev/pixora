import { expect, type Page, test } from '@playwright/test';

import { dragTouch } from './fixtures/drag-touch';
import { harborHeight, harborPage, harborWidth, stageFit, supplyTouchPoints } from './fixtures/harbor-page';

async function samplePixel(page: Page, column: number, row: number) {
  return page.evaluate(
    ({ x, y, width, height }) =>
      new Promise<number[]>((resolve) => {
        requestAnimationFrame(() => {
          const canvas = document.querySelector('canvas')!;
          const sample = document.createElement('canvas');
          const scale = Math.min(canvas.width / width, canvas.height / height);
          const left = (canvas.width - width * scale) / 2;
          const top = (canvas.height - height * scale) / 2;

          sample.width = sample.height = 1;
          const ctx = sample.getContext('2d')!;

          ctx.drawImage(canvas, left + x * scale, top + y * scale, 1, 1, 0, 0, 1, 1);
          resolve([...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3));
        });
      }),
    { x: column, y: row, width: harborWidth, height: harborHeight },
  );
}

test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

for (const [width, height] of [
  [390, 844],
  [844, 390],
]) {
  test(`draws and operates the touch controls at ${width} × ${height}`, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height });

    await supplyTouchPoints(page);

    await page.goto('./');

    const { canvas, status, button } = harborPage(page);
    const { left, top, scale } = stageFit(width, height);
    const tap = (x: number, y: number) => page.touchscreen.tap(left + x * scale, top + y * scale);
    const padSize = Math.min(84, Math.max(72, Math.ceil(44 / scale)));
    const stickX = 19 + padSize / 2;
    const steerX = stickX + padSize * 0.4;
    const fireX = harborWidth - stickX;
    const send = await dragTouch(page, browserName);

    await expect(canvas).toBeFocused();

    await tap(210, 500);

    await expect(status).toHaveText('Wave 1 of 3. Use the stick to steer. Hold FIRE to shoot.');

    await expect
      .poll(async () => {
        const [red, , blue] = await samplePixel(page, stickX, 690);

        return blue - red;
      })
      .toBeGreaterThan(50);

    await send('touchStart', left + steerX * scale, top + 690 * scale);

    await expect
      .poll(async () => {
        const hull = await samplePixel(page, 396, 600);

        return Math.max(...[25, 74, 87].map((channel, index) => Math.abs(channel - hull[index])));
      })
      .toBeLessThan(8);

    await send('touchEnd', left + steerX * scale, top + 690 * scale);

    await expect
      .poll(async () => {
        const [red, green] = await samplePixel(page, fireX, 670);

        return red - green;
      })
      .toBeGreaterThan(50);

    await send('touchStart', left + fireX * scale, top + 670 * scale);

    await expect
      .poll(async () => {
        const rgb = await samplePixel(page, fireX, 670);

        return Math.min(...rgb);
      })
      .toBeGreaterThan(180);

    await send('touchEnd', left + fireX * scale, top + 670 * scale);

    await tap(350, 38);

    await expect(status).toHaveText('Patrol paused. Wave 1 of 3.');

    await expect(button('Resume patrol')).toBeVisible();

    await expect
      .poll(async () => {
        const resumeFill = await samplePixel(page, 90, 399);

        return Math.max(...[136, 234, 210].map((channel, index) => Math.abs(channel - resumeFill[index])));
      })
      .toBeLessThan(8);
  });
}
