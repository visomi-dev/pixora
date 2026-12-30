import { expect, type Page, test } from '@playwright/test';

test.use({ viewport: { width: 640, height: 480 }, deviceScaleFactor: 1 });

type Point = readonly [x: number, y: number];
type RGB = readonly [red: number, green: number, blue: number];

const background: RGB = [16, 27, 43];
const panel: RGB = [32, 48, 68];
const mint: RGB = [99, 224, 190];
const amber: RGB = [246, 172, 70];

async function open(page: Page, screen: string) {
  await page.goto('./');

  const button = page.getByRole('button', { name: screen, exact: true });

  await expect(button).toBeVisible();

  const bounds = await button.boundingBox();

  if (!bounds) {
    throw new Error(`Missing bounds for ${screen}`);
  }

  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);

  await expect(page.getByRole('button', { name: 'Back to menu' })).toBeVisible();
}

async function pixels(page: Page, points: readonly Point[]) {
  return page.getByLabel('Pixora Workbench', { exact: true }).evaluate((element: HTMLCanvasElement, locations) => {
    const sample = document.createElement('canvas');

    sample.width = locations.length;
    sample.height = 1;

    const context = sample.getContext('2d')!;

    for (const [index, [x, y]] of locations.entries()) {
      context.drawImage(element, x, y, 1, 1, index, 0, 1, 1);
    }

    const rgba = context.getImageData(0, 0, locations.length, 1).data;

    return locations.map((_, index) => [...rgba.slice(index * 4, index * 4 + 3)]);
  }, points);
}

function pixelError(page: Page, samples: readonly (readonly [Point, RGB])[]) {
  const positions = samples.map(([point]) => point);

  return async () => {
    const actual = await pixels(page, positions);
    const errors = samples.flatMap(([, color], i) => color.map((channel, j) => Math.abs(channel - actual[i][j])));

    return Math.max(...errors);
  };
}

test('draws a graphics mask and clips it against a second mask', async ({ page }) => {
  await open(page, 'Masks');

  await expect
    .poll(
      pixelError(page, [
        [[150, 232], mint],
        [[80, 160], background],
        [[390, 234], background],
        [
          [445, 234],
          [154, 140, 255],
        ],
        [[500, 234], amber],
      ]),
    )
    .toBeLessThanOrEqual(2);
});

test('renders normal, additive, multiply and screen overlaps', async ({ page }) => {
  await open(page, 'Blend modes');

  await expect
    .poll(
      pixelError(page, [
        [
          [78, 240],
          [32, 128, 160],
        ],
        [
          [226, 240],
          [160, 176, 192],
        ],
        [
          [374, 240],
          [16, 24, 20],
        ],
        [
          [522, 240],
          [144, 152, 172],
        ],
      ]),
    )
    .toBeLessThanOrEqual(2);
});

test('composes opacity, channel swapping and blur', async ({ page }) => {
  await open(page, 'Filters');

  await expect
    .poll(
      pixelError(page, [
        [
          [72, 206],
          [124, 52, 54],
        ],
        [
          [100, 240],
          [131, 100, 57],
        ],
        [
          [252, 206],
          [64, 76, 232],
        ],
        [
          [451, 284],
          [178, 128, 62],
        ],
        [
          [470, 187],
          [120, 51, 53],
        ],
        [[470, 160], background],
      ]),
    )
    .toBeLessThanOrEqual(2);
});

test('lays out a padded row and keeps the menu in native Tab order', async ({ page }) => {
  await page.goto('./');

  const masks = page.getByRole('button', { name: 'Masks', exact: true });
  const blend = page.getByRole('button', { name: 'Blend modes', exact: true });
  const layout = page.getByRole('button', { name: 'Layout', exact: true });

  await expect(masks).toBeVisible();

  const bounds = await masks.boundingBox();

  expect(bounds).toEqual({ x: 32, y: 88, width: 240, height: 36 });

  await page.keyboard.down('Tab');

  await expect(masks).toBeFocused();

  await expect(masks).toHaveCSS('outline-style', 'none');

  await expect
    .poll(
      pixelError(page, [
        [
          [32, 104],
          [255, 255, 255],
        ],
      ]),
    )
    .toBeLessThanOrEqual(2);

  await page.keyboard.down('Tab');

  await expect(blend).toBeFocused();

  await page.keyboard.up('Tab');

  await page.keyboard.press('Shift+Tab');

  await expect(masks).toBeFocused();

  await layout.focus();

  await page.keyboard.press('Enter');

  await expect(page.getByRole('button', { name: 'Back to menu' })).toBeVisible();

  await expect
    .poll(
      pixelError(page, [
        [[100, 248], mint],
        [[268, 248], amber],
        [
          [400, 248],
          [154, 140, 255],
        ],
        [[78, 248], panel],
      ]),
    )
    .toBeLessThanOrEqual(2);
});

test('clicking a row focuses the canvas and clears the row focus ring', async ({ page }) => {
  await open(page, 'Scroll list');

  const canvas = page.getByLabel('Pixora Workbench', { exact: true });
  const row = page.getByRole('button', { name: 'Row 1', exact: true });

  await row.focus();

  await expect(row).toBeFocused();

  await expect
    .poll(
      pixelError(page, [
        [
          [76, 145],
          [255, 255, 255],
        ],
      ]),
    )
    .toBeLessThanOrEqual(2);

  await page.mouse.click(120, 145);

  await expect(canvas).toBeFocused();

  await expect
    .poll(async () => {
      const samples = await pixels(page, [[76, 145]]);

      return samples[0][0];
    })
    .toBeLessThan(180);
});

async function rowY(page: Page, row: number) {
  const bounds = await page.getByRole('button', { name: `Row ${row}`, exact: true }).boundingBox();

  return bounds?.y ?? 0;
}

async function verifyWheel(
  page: Page,
  { browserName, isMobile }: { browserName: string; isMobile: boolean },
  [clientX, clientY]: Point,
  deltaY: number,
  handledBy: 'list' | 'page',
) {
  // Playwright's native mouse wheel is unavailable in mobile WebKit.
  if (browserName === 'webkit' && isMobile) {
    const prevented = await page
      .getByLabel('Pixora Workbench', { exact: true })
      .evaluate(
        (canvas, init) => !canvas.dispatchEvent(new WheelEvent('wheel', { ...init, bubbles: true, cancelable: true })),
        { clientX, clientY, deltaY },
      );

    expect(prevented).toBe(handledBy === 'list');

    return;
  }

  await page.mouse.move(clientX, clientY);

  await page.mouse.wheel(0, deltaY);

  if (handledBy === 'page') {
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  }
}

test('scrolls by wheel and drag, then hands wheel movement back to the page', async ({
  page,
  browserName,
  isMobile,
}) => {
  const browser = { browserName, isMobile };

  await open(page, 'Scroll list');

  const group = page.getByRole('group', { name: 'Sample rows' });

  await expect(group).toBeVisible();

  const bounds = await group.boundingBox();
  const top = await rowY(page, 3);

  expect(bounds).toEqual({ x: 64, y: 120, width: 320, height: 264 });
  expect(top).toBe(244);

  await verifyWheel(page, browser, [200, 230], 56, 'list');

  await expect.poll(() => rowY(page, 3)).toBe(188);

  const pageTop = await page.evaluate(() => window.scrollY);

  expect(pageTop).toBe(0);

  await page.mouse.move(200, 300);

  await page.mouse.down();

  await page.mouse.move(200, 238, { steps: 5 });

  await expect.poll(() => rowY(page, 3)).toBeLessThan(150);

  await page.mouse.up();

  await group.focus();

  await page.keyboard.press('End');

  await expect.poll(() => rowY(page, 10)).toBe(324);

  await verifyWheel(page, browser, [200, 238], 400, 'page');
});

test('scrolls with a held key and reveals a focused button', async ({ page }) => {
  await open(page, 'Scroll list');

  const back = page.getByRole('button', { name: 'Back to menu' });
  const group = page.getByRole('group', { name: 'Sample rows' });
  const first = page.getByRole('button', { name: 'Row 1', exact: true });
  const last = page.getByRole('button', { name: 'Row 10', exact: true });

  await page.keyboard.press('Tab');

  await expect(back).toBeFocused();

  await page.keyboard.press('Tab');

  await expect(group).toBeFocused();

  await expect(group).toHaveCSS('outline-style', 'solid');

  await expect(group).toHaveCSS('outline-width', '2px');

  await expect(group).toHaveCSS('outline-color', 'rgb(255, 255, 255)');

  await expect(group).toHaveCSS('box-shadow', 'rgb(17, 17, 17) 0px 0px 0px 4px');

  await page.keyboard.press('Tab');

  await expect(first).toBeFocused();

  await first.blur();

  await group.focus();

  await page.keyboard.down('ArrowDown');

  await expect.poll(() => rowY(page, 3)).toBeLessThan(244);

  const position = await rowY(page, 3);

  await page.keyboard.down('ArrowDown');

  await page.keyboard.down('ArrowDown');

  await expect.poll(() => rowY(page, 3)).toBeLessThan(position);

  await page.keyboard.up('ArrowDown');

  await last.focus();

  await expect(last).toBeFocused();

  await expect.poll(() => rowY(page, 10)).toBe(324);

  await page.keyboard.press('Space');

  await expect
    .poll(
      pixelError(page, [
        [
          [90, 350],
          [56, 110, 104],
        ],
      ]),
    )
    .toBeLessThanOrEqual(2);
});

test('recognizes tap and swipe with real canvas pointer events', async ({ page }) => {
  await open(page, 'Gestures');

  await page.mouse.click(240, 300);

  await expect.poll(pixelError(page, [[[100, 200], mint]])).toBeLessThanOrEqual(2);

  await page.mouse.move(200, 300);

  await page.mouse.down();

  await page.mouse.move(360, 300, { steps: 8 });

  await page.mouse.up();

  await expect
    .poll(
      pixelError(page, [
        [[100, 200], panel],
        [[270, 200], mint],
      ]),
    )
    .toBeLessThanOrEqual(2);
});

test('reports stick movement and held fire on the virtual pad', async ({ page }) => {
  await open(page, 'Virtual gamepad');

  await page.mouse.move(232, 220);

  await page.mouse.down();

  await page.mouse.move(275, 220);

  await expect
    .poll(
      pixelError(page, [
        [
          [300, 366],
          [45, 96, 94],
        ],
      ]),
    )
    .toBeLessThanOrEqual(2);

  await page.mouse.up();

  await expect.poll(pixelError(page, [[[300, 366], background]])).toBeLessThanOrEqual(2);

  await page.mouse.move(328, 200);

  await page.mouse.down();

  await expect.poll(pixelError(page, [[[210, 366], mint]])).toBeLessThanOrEqual(2);

  await page.mouse.up();

  await expect
    .poll(
      pixelError(page, [
        [
          [210, 366],
          [45, 96, 94],
        ],
      ]),
    )
    .toBeLessThanOrEqual(2);
});

test('loads, unloads and reloads two frames from a spritesheet', async ({ page }) => {
  await open(page, 'Assets');

  const load = page.getByRole('button', { name: 'Load tiles', exact: true });
  const unload = page.getByRole('button', { name: 'Unload tiles', exact: true });

  await expect
    .poll(
      pixelError(page, [
        [[120, 230], panel],
        [[295, 230], panel],
      ]),
    )
    .toBeLessThanOrEqual(2);

  await load.focus();

  await page.keyboard.press('Enter');

  await expect(unload).toBeFocused();

  await expect
    .poll(
      pixelError(page, [
        [[120, 230], amber],
        [[295, 230], mint],
      ]),
    )
    .toBeLessThanOrEqual(2);

  await page.keyboard.press('Enter');

  await expect(load).toBeFocused();

  await expect
    .poll(
      pixelError(page, [
        [[120, 230], panel],
        [[295, 230], panel],
      ]),
    )
    .toBeLessThanOrEqual(2);

  await page.keyboard.press('Enter');

  await expect(unload).toBeFocused();

  await expect
    .poll(
      pixelError(page, [
        [[120, 230], amber],
        [[295, 230], mint],
      ]),
    )
    .toBeLessThanOrEqual(2);
});
