import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // Observe PixiJS creating the textures for the HUD, touch controls, and pause text.
  await page.addInitScript(() => {
    const measureText = CanvasRenderingContext2D.prototype.measureText;
    const fillText = CanvasRenderingContext2D.prototype.fillText;

    CanvasRenderingContext2D.prototype.measureText = function (text) {
      if (/^WAVE +1 \/ 3$/.test(text)) {
        document.documentElement.dataset['wave'] = text.replaceAll(/ +/g, ' ');
      } else if (text === 'Resume patrol') {
        document.documentElement.dataset['pauseAction'] = text;
      } else if (text === 'HOLD FIRE TO SHOOT') {
        document.documentElement.dataset['touchHint'] = text;
      }

      return measureText.call(this, text);
    };
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text === 'Patrol paused') {
        document.documentElement.dataset['pauseTitle'] = text;
      } else if (text === 'FIRE') {
        document.documentElement.dataset['fireButton'] = text;
      }

      fillText.call(this, text, x, y, maxWidth);
    };
  });
});

test('starts the first wave and draws the pause overlay', async ({ page }) => {
  await page.goto('./');

  await expect(page).toHaveTitle('Lantern Harbor');

  await expect(page.getByRole('status')).toBeHidden();

  const canvas = page.getByLabel('Lantern Harbor', { exact: true });

  await expect(canvas).toBeFocused();

  await canvas.press('Enter');

  const state = page.locator('html');

  await expect(state).toHaveAttribute('data-wave', 'WAVE 1 / 3');

  await canvas.press('Escape');

  await expect(state).toHaveAttribute('data-pause-title', 'Patrol paused');

  await expect(state).toHaveAttribute('data-pause-action', 'Resume patrol');
});

test.describe('touch controls', () => {
  test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test.beforeEach(async ({ page }) => {
    // Supply the iPhone touch-point count that Playwright's WebKit emulation omits.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
    });
  });

  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    test(`renders the touch controls at ${width} × ${height}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height });

      await page.goto('./');

      const canvas = page.getByLabel('Lantern Harbor', { exact: true });
      const state = page.locator('html');
      const scale = Math.min(width / 420, height / 740);
      const left = (width - 420 * scale) / 2;
      const top = (height - 740 * scale) / 2;
      const tap = (x: number, y: number) => page.touchscreen.tap(left + x * scale, top + y * scale);

      await expect(canvas).toBeFocused();

      await tap(210, 500);

      await expect(state).toHaveAttribute('data-wave', 'WAVE 1 / 3');

      await expect(state).toHaveAttribute('data-fire-button', 'FIRE');

      await expect(state).toHaveAttribute('data-touch-hint', 'HOLD FIRE TO SHOOT');

      await page.evaluate(() => document.fonts.ready);

      await page.screenshot({ path: testInfo.outputPath(`phone-${width}x${height}.png`) });

      await tap(350, 38);

      await expect(state).toHaveAttribute('data-pause-title', 'Patrol paused');
    });
  }
});
