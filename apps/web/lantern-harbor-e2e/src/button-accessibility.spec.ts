import { join } from 'node:path';

import { devices, expect, type Page, test } from '@playwright/test';

let script: string;

async function expectChromiumAccessibilityTree(page: Page, browserName: string): Promise<void> {
  // CDP exposes Chromium's full native accessibility tree.
  if (browserName !== 'chromium') {
    return;
  }

  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');

  await session.detach();

  const accessibleButtons = nodes
    .filter((node) => !node.ignored && node.role?.value === 'button')
    .map((node) => ({
      name: String(node.name?.value ?? ''),
      disabled: node.properties?.some(({ name, value }) => name === 'disabled' && value.value === true) ?? false,
    }));

  expect(accessibleButtons).toHaveLength(3);
  expect(accessibleButtons).toEqual(
    expect.arrayContaining([
      { name: 'Update', disabled: false },
      { name: 'Close panel', disabled: true },
      { name: 'Other app', disabled: false },
    ]),
  );
}

test.beforeAll(async () => {
  const { build, defaultClientConditions } = await import('vite');
  const result = await build({
    configFile: false,
    resolve: { conditions: ['@pixora/source', ...defaultClientConditions] },
    build: {
      write: false,
      rolldownOptions: { output: { codeSplitting: false } },
      lib: {
        entry: join(__dirname, 'fixtures/button-page.ts'),
        formats: ['es'],
        fileName: 'button-fixture',
      },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  const chunk = outputs
    .flatMap((output) => ('output' in output ? output.output : []))
    .find((output) => output.type === 'chunk' && output.isEntry);

  if (chunk?.type !== 'chunk') {
    throw new Error('Could not bundle the Button browser fixture.');
  }

  script = chunk.code;
});

for (const viewport of [
  {
    width: 390,
    height: 844,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: devices['Pixel 7'].userAgent,
  },
  { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
]) {
  const { width, height, ...device } = viewport;

  test.describe(`Button API at ${width}×${height}`, () => {
    test.use({ viewport: { width, height }, ...device });

    test('mirrors state and bounds, preserves pointer input and restores keyboard focus', async ({
      browserName,
      page,
    }) => {
      await page.route('**/button-fixture.html', (route) =>
        route.fulfill({
          contentType: 'text/html',
          headers: { 'content-security-policy': "default-src 'self'; style-src 'self'" },
          body: `<!doctype html>
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <link rel="stylesheet" href="./button-fixture.css">
          <div id="fixture"></div><div id="other"></div>
          <script type="module" src="./button-fixture.mjs"></script>`,
        }),
      );

      await page.route('**/button-fixture.css', (route) =>
        route.fulfill({
          contentType: 'text/css',
          body: 'body { min-height: 1600px; margin: 200px 0 0; } #fixture, #other { width: 380px; height: 260px; }',
        }),
      );

      await page.route('**/button-fixture.mjs', (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: script,
        }),
      );

      await page.goto('./button-fixture.html');

      const fixture = page.locator('#fixture');
      const canvas = page.getByLabel('Fixture canvas');
      const update = page.getByRole('button', { name: 'Update', exact: true });
      const close = page.getByRole('button', { name: 'Close panel', exact: true });
      const other = page.getByRole('button', { name: 'Other app', exact: true });
      const taps = () => page.evaluate(() => window.buttonFixture.taps());
      const shots = () => page.evaluate(() => window.buttonFixture.shots());

      await expect(page.getByRole('button')).toHaveCount(3);

      await expect(update).toBeEnabled();

      await expect(close).toBeDisabled();

      await expect(other).toBeEnabled();

      await expect(other).toBeVisible();

      await expectChromiumAccessibilityTree(page, browserName);

      await close.dispatchEvent('click');

      const disabledClick = await taps();

      expect(disabledClick).toBe(0);

      await expect(canvas).toBeFocused();

      await page.keyboard.press('Tab');

      await expect(update).toBeFocused();

      await page.keyboard.press('Tab');

      await expect(page.locator('#other canvas')).toBeFocused();

      await page.keyboard.press('Shift+Tab');

      await expect(update).toBeFocused();

      await page.keyboard.down('Enter');

      await page.keyboard.down('Enter');

      await page.keyboard.up('Enter');

      const enterWithRepeat = await taps();

      expect(enterWithRepeat).toBe(1);

      await page.evaluate(() => window.buttonFixture.rename());

      const updated = page.getByRole('button', { name: 'Updated', exact: true });

      await expect(updated).toBeFocused();

      await updated.dispatchEvent('click');

      const screenReaderClick = await taps();

      expect(screenReaderClick).toBe(2);

      await page.evaluate(() => window.scrollTo(0, 150));

      await expect
        .poll(() =>
          updated.evaluate((element) => {
            const button = element.getBoundingClientRect();
            const game = document.querySelector('#fixture canvas')!.getBoundingClientRect();

            const actual = [button.left - game.left, button.top - game.top, button.width, button.height];
            const expected = [15, 40.5, 90, 28.5];

            return Math.max(...actual.map((value, index) => Math.abs(value - expected[index])));
          }),
        )
        .toBeLessThan(0.1);

      const box = await updated.boundingBox();

      expect(box).not.toBeNull();

      await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);

      await expect.poll(taps).toBe(3);

      await updated.focus();

      await page.keyboard.down('Space');

      await page.evaluate(() => window.buttonFixture.hide());

      await expect(updated).toHaveCount(0);

      await expect(canvas).toBeFocused();

      await page.keyboard.down('Space');

      await page.keyboard.up('Space');

      await expect.poll(shots).toBe(0);

      const heldSpace = await taps();

      expect(heldSpace).toBe(3);

      await page.keyboard.press('Space');

      await expect.poll(shots).toBe(1);

      await page.evaluate(() => {
        window.buttonFixture.show();
        window.buttonFixture.enable();
      });

      await expect(close).toBeEnabled();

      await page.keyboard.press('Tab');

      await page.keyboard.press('Tab');

      await expect(close).toBeFocused();

      await page.keyboard.press('Space');

      const spaceActivation = await taps();

      expect(spaceActivation).toBe(4);

      await page.evaluate(() => window.buttonFixture.openPixiDisplay());

      await expect(page.getByRole('button', { name: 'Pixi display' })).toBeVisible();

      await other.focus();

      await page.evaluate(() => window.buttonFixture.destroy());

      await expect(fixture.locator('*')).toHaveCount(0);

      await expect(other).toBeFocused();

      await page.keyboard.press('Enter');

      const secondAppActivation = await taps();

      expect(secondAppActivation).toBe(5);
    });
  });
}
