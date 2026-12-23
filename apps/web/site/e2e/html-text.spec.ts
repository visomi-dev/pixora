import { fileURLToPath } from 'node:url';

import { expect, test, type Locator } from '@playwright/test';
import { build, defaultClientConditions } from 'vite';

let script: string;

test.beforeAll(async () => {
  const entry = fileURLToPath(new URL('./fixtures/html-text.ts', import.meta.url));
  const bundle = await build({
    configFile: false,
    logLevel: 'warn',
    resolve: { conditions: ['@pixora/source', ...defaultClientConditions] },
    build: {
      write: false,
      lib: { entry, formats: ['es'] },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });

  const result = Array.isArray(bundle) ? bundle[0] : bundle;
  const [chunk, ...extra] = result && 'output' in result ? result.output : [];

  if (chunk?.type !== 'chunk' || extra.length) {
    throw new Error('Expected a single HTMLText fixture bundle.');
  }

  script = chunk.code;
});

async function textColor(canvas: Locator) {
  const screenshot = await canvas.screenshot();
  const png = screenshot.toString('base64');

  return canvas.evaluate(async (_canvas, encoded) => {
    const image = new Image();

    image.src = `data:image/png;base64,${encoded}`;

    await image.decode();

    const copy = document.createElement('canvas');

    copy.width = image.width;
    copy.height = image.height;

    const context = copy.getContext('2d', { willReadFrequently: true });

    if (!context) {
      throw new Error('Could not sample canvas pixels.');
    }

    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, copy.width, copy.height);
    let red = 0;
    let green = 0;

    for (let i = 0; i < data.length; i += 4) {
      red += Number(data[i] > 200 && data[i + 1] < 50);
      green += Number(data[i + 1] > 200 && data[i] < 50);
    }

    return { red: red > 100, green: green > 100 };
  }, png);
}

test('draws new and changed HTMLText in a quiet WebGL scene', async ({ page }) => {
  await page.setContent(`
    <button id="add" disabled>Add text</button>
    <button id="change" disabled>Change text</button>
    <main style="width: 240px; height: 80px"></main>
  `);

  await page.addScriptTag({ type: 'module', content: script });

  const canvas = page.locator('canvas');

  await page.getByRole('button', { name: 'Add text' }).click();

  await expect.poll(() => textColor(canvas)).toEqual({ red: true, green: false });

  await page.getByRole('button', { name: 'Change text' }).click();

  await expect.poll(() => textColor(canvas)).toEqual({ red: false, green: true });
});
