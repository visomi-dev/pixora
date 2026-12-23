import { join } from 'node:path';

import { devices, expect, type Page, test } from '@playwright/test';

async function captureFocus(page: Page, width: number, height: number): Promise<void> {
  const output = process.env['VIS355_SCREENSHOTS'];

  if (output) {
    await page.screenshot({ path: join(output, `focus-${width}x${height}.png`), scale: 'css' });
  }
}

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

  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height }, ...device });

    test('navigates Lantern Harbor without a pointer', async ({ page }) => {
      await page.goto('./');

      const canvas = page.getByLabel('Lantern Harbor', { exact: true });
      const start = page.getByRole('button', { name: 'Start patrol' });
      const instructions = page.getByRole('button', { name: 'How to play' });

      await expect(canvas).toBeFocused();

      await expect(page.getByRole('button')).toHaveCount(2);

      await expect(page.locator('#game')).toMatchAriaSnapshot(`
        - button "Start patrol"
        - button "How to play"
      `);

      await page.keyboard.press('Tab');

      await expect(start).toBeFocused();

      await expect(start).toHaveCSS('outline-style', 'solid');

      await captureFocus(page, width, height);

      await page.keyboard.press('Tab');

      await expect(instructions).toBeFocused();

      await page.keyboard.press('Shift+Tab');

      await expect(start).toBeFocused();

      await page.keyboard.press('Tab');

      await page.keyboard.press('Enter');

      const back = page.getByRole('button', { name: 'Back to menu' });

      await expect(back).toBeVisible();

      await expect(canvas).toBeFocused();

      await page.keyboard.press('Tab');

      await expect(back).toBeFocused();

      await page.keyboard.press('Space');

      await expect(start).toBeVisible();

      await expect(canvas).toBeFocused();

      await page.keyboard.press('Tab');

      await expect(start).toBeFocused();

      await page.keyboard.press('Enter');

      const pause = page.getByRole('button', { name: 'Pause', exact: true });
      const resume = page.getByRole('button', { name: 'Resume patrol' });
      const exit = page.getByRole('button', { name: 'Return to menu' });

      await expect(pause).toBeVisible();

      await expect(canvas).toBeFocused();

      await page.keyboard.press('Tab');

      await expect(pause).toBeFocused();

      await page.keyboard.press('Space');

      await expect(resume).toBeVisible();

      await expect(pause).toHaveCount(0);

      await expect(page.locator('#game').getByRole('button')).toHaveCount(2);

      await expect(canvas).toBeFocused();

      await page.evaluate(() => {
        const link = document.createElement('a');

        link.href = '#after-game';
        link.textContent = 'After the game';
        document.querySelector('#game')!.after(link);
      });

      const afterGame = page.getByRole('link', { name: 'After the game' });

      await page.keyboard.press('Tab');

      await expect(resume).toBeFocused();

      await page.keyboard.press('Shift+Tab');

      await expect(canvas).toBeFocused();

      await page.keyboard.press('Tab');

      await expect(resume).toBeFocused();

      await page.keyboard.press('Tab');

      await expect(exit).toBeFocused();

      await page.keyboard.press('Tab');

      await expect(afterGame).toBeFocused();

      await page.keyboard.press('Shift+Tab');

      await expect(exit).toBeFocused();

      await page.keyboard.press('Shift+Tab');

      await expect(resume).toBeFocused();

      await page.keyboard.press('Enter');

      await expect(pause).toBeVisible();

      await expect(resume).toHaveCount(0);

      await expect(canvas).toBeFocused();

      await page.keyboard.press('KeyP');

      await expect(resume).toBeVisible();

      await page.keyboard.press('Tab');

      await expect(resume).toBeFocused();

      await page.keyboard.press('Escape');

      await expect(pause).toBeVisible();

      await expect(canvas).toBeFocused();
    });
  });
}
