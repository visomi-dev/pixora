import type { Page } from '@playwright/test';

export const harborWidth = 420;
export const harborHeight = 740;

export async function observePatrolText(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const { measureText, fillText } = CanvasRenderingContext2D.prototype;

    CanvasRenderingContext2D.prototype.measureText = function (text) {
      const wave = /^WAVE +(\d) \/ 3$/.exec(text)?.[1];

      if (wave) {
        const data = document.documentElement.dataset;

        if (!(data['patrolWaves'] ?? '').includes(wave)) {
          data['patrolWaves'] = (data['patrolWaves'] ?? '') + wave;
        }
      }

      return measureText.call(this, text);
    };

    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      const data = document.documentElement.dataset;

      if (text === 'Harbor secured' || text === 'Lights out') {
        data['patrolResult'] = text;
      }

      // The result score is drawn in 18px text before the best score in the same size.
      if (data['patrolResult'] && !data['patrolScore'] && /^\d+$/.test(text) && /\b18px\b/.test(this.font)) {
        data['patrolScore'] = text;
      }

      fillText.call(this, text, x, y, maxWidth);
    };
  });
}

export async function readPatrolFrame(page: Page) {
  return page.evaluate(
    async ({ width, height }) => {
      // Sample after Pixi's frame callback, before the browser clears the WebGL drawing buffer.
      return new Promise<{
        time: number;
        result?: string;
        ship?: number;
        target?: { x: number; y: number; shard: boolean };
      }>((resolve) => {
        requestAnimationFrame((time) => {
          const result = document.documentElement.dataset['patrolResult'];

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
                resolve({ time, ship, target: { x, y: y - 4, shard: true } });

                return;
              }

              if (
                matches(x, y, 233, 250, 247) &&
                glass.some(([r, g, b]) => matches(x - 3, y, r, g, b) && matches(x + 3, y, r, g, b))
              ) {
                resolve({ time, ship, target: { x, y, shard: false } });

                return;
              }
            }
          }

          resolve({ time, ship });
        });
      });
    },
    { width: harborWidth, height: harborHeight },
  );
}
