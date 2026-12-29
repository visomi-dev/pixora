import type { Page } from '@playwright/test';

import { harborHeight, harborWidth } from './harbor-page';

export async function readPatrolFrame(page: Page) {
  return page.evaluate(
    async ({ width, height }) => {
      // Sample after the game's frame callback, before the browser clears the WebGL drawing buffer.
      return new Promise<{
        time: number;
        result?: string;
        wave?: number;
        ship?: number;
        target?: { x: number; y: number; shard: boolean };
      }>((resolve) => {
        requestAnimationFrame((time) => {
          const status = document.querySelector('[role="status"]')!.textContent ?? '';
          const result = /^(Harbor secured|Lights out)/.exec(status)?.[0];
          const wave = Number(/^Wave (\d) of 3/.exec(status)?.[1]);

          if (result) {
            resolve({ time, result });

            return;
          }

          const canvas = document.querySelector('canvas')!;
          const scale = Math.min(canvas.width / width, canvas.height / height);
          const sample = document.createElement('canvas');

          sample.width = width;
          sample.height = 500;

          const context = sample.getContext('2d', { willReadFrequently: true })!;
          const top = 105;

          context.drawImage(
            canvas,
            (canvas.width - width * scale) / 2,
            (canvas.height - height * scale) / 2 + top * scale,
            width * scale,
            sample.height * scale,
            0,
            0,
            sample.width,
            sample.height,
          );

          const { data } = context.getImageData(0, 0, sample.width, sample.height);
          const matches = (x: number, y: number, r: number, g: number, b: number) => {
            const index = ((y - top) * width + x) * 4;

            return (
              Math.abs(data[index] - r) <= 8 && Math.abs(data[index + 1] - g) <= 8 && Math.abs(data[index + 2] - b) <= 8
            );
          };
          const hull: number[] = [];

          for (let x = 0; x < width; x++) {
            if (matches(x, 600, 25, 74, 87)) {
              hull.push(x);
            }
          }

          const ship = hull.length >= 10 ? (hull[0] + hull.at(-1)!) / 2 : undefined;
          const glass = [
            [145, 218, 250],
            [243, 169, 224],
            [255, 201, 126],
          ];

          // Scan up from the tide line. Shards have a solid purple center.
          // The larger lanterns have a white core surrounded by colored glass.
          for (let y = 551; y >= top + 4; y--) {
            for (let x = 24; x < width - 24; x++) {
              if (matches(x - 3, y, 73, 51, 84) && matches(x + 3, y, 73, 51, 84)) {
                resolve({ time, ship, wave, target: { x, y: y - 4, shard: true } });

                return;
              }

              if (
                matches(x, y, 233, 250, 247) &&
                glass.some(([r, g, b]) => matches(x - 3, y, r, g, b) && matches(x + 3, y, r, g, b))
              ) {
                resolve({ time, ship, wave, target: { x, y, shard: false } });

                return;
              }
            }
          }

          resolve({ time, ship, wave });
        });
      });
    },
    { width: harborWidth, height: harborHeight },
  );
}
