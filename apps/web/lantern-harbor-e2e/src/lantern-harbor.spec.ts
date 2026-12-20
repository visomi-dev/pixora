import { expect, test } from '@playwright/test';

test('starts the first wave from the main menu', async ({ page }) => {
  // PixiJS measures HUD text before rasterizing it into a texture.
  await page.addInitScript(() => {
    const measureText = CanvasRenderingContext2D.prototype.measureText;

    CanvasRenderingContext2D.prototype.measureText = function (text) {
      if (/^WAVE +1 \/ 3$/.test(text)) {
        document.documentElement.dataset['wave'] = text.replaceAll(/ +/g, ' ');
      }

      return measureText.call(this, text);
    };
  });

  await page.goto('./');

  await expect(page).toHaveTitle('Lantern Harbor');

  await expect(page.getByRole('status')).toBeHidden();

  const canvas = page.getByLabel('Lantern Harbor', { exact: true });

  await expect(canvas).toBeFocused();

  await canvas.press('Enter');

  await expect(page.locator('html')).toHaveAttribute('data-wave', 'WAVE 1 / 3');
});
