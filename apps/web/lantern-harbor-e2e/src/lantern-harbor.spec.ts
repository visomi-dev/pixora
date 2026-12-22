import { expect, test } from '@playwright/test';

test('starts the first wave and draws the pause overlay', async ({ page }) => {
  // Observe PixiJS creating the textures for the HUD and pause text.
  await page.addInitScript(() => {
    const measureText = CanvasRenderingContext2D.prototype.measureText;
    const fillText = CanvasRenderingContext2D.prototype.fillText;

    CanvasRenderingContext2D.prototype.measureText = function (text) {
      if (/^WAVE +1 \/ 3$/.test(text)) {
        document.documentElement.dataset['wave'] = text.replaceAll(/ +/g, ' ');
      } else if (text === 'Resume patrol') {
        document.documentElement.dataset['pauseAction'] = text;
      }

      return measureText.call(this, text);
    };
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text === 'Patrol paused') {
        document.documentElement.dataset['pauseTitle'] = text;
      }

      fillText.call(this, text, x, y, maxWidth);
    };
  });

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
