import { expect, type Page, test } from '@playwright/test';

import { expectActions, harborPage } from './fixtures/harbor-page';

const menu = { 'Start patrol': [50, 473, 320, 52], 'How to play': [50, 540, 320, 52] } as const;
const pause = { 'Resume patrol': [67, 373, 286, 52], 'Return to menu': [67, 441, 286, 52] } as const;

async function instructions(page: Page) {
  const { button, canvas, status } = harborPage(page);

  await page.keyboard.press('Tab');

  await expect(button('Start patrol')).toBeFocused();

  await expect(button('Start patrol')).toHaveCSS('outline-style', 'solid');

  await page.keyboard.press('Tab');

  await expect(button('How to play')).toBeFocused();

  await page.keyboard.press('Shift+Tab');

  await expect(button('Start patrol')).toBeFocused();

  await page.keyboard.press('Tab');

  await page.keyboard.press('Enter');

  await expect(status).toContainText('How to play');

  await expectActions(page, { 'Back to menu': [50, 601, 320, 52] });

  await expect(canvas).toBeFocused();

  await page.keyboard.press('Tab');

  await expect(button('Back to menu')).toBeFocused();

  await page.keyboard.press('Space');

  await expect(status).toContainText('Lantern Harbor menu');

  await expect(canvas).toBeFocused();
}

async function pausePatrol(page: Page) {
  const { button, canvas, status } = harborPage(page);

  await page.keyboard.press('Tab');

  await expect(button('Start patrol')).toBeFocused();

  await page.keyboard.press('Enter');

  await expect(status).toContainText('Wave 1 of 3');

  await expectActions(page, { Pause: [299, 15, 102, 46] });

  await expect(canvas).toBeFocused();

  await page.keyboard.press('Tab');

  await expect(button('Pause')).toBeFocused();

  await page.keyboard.press('Space');

  await expect(status).toContainText('Patrol paused');

  await expectActions(page, pause);

  await expect(canvas).toBeFocused();
}

async function resumeAndLeave(page: Page) {
  const { button, canvas, status } = harborPage(page);

  await page.keyboard.press('Tab');

  await expect(button('Resume patrol')).toBeFocused();

  await page.keyboard.press('Tab');

  await expect(button('Return to menu')).toBeFocused();

  await page.keyboard.press('Shift+Tab');

  await expect(button('Resume patrol')).toBeFocused();

  await page.keyboard.press('Enter');

  await expect(button('Pause')).toBeVisible();

  await expect(button('Resume patrol')).toHaveCount(0);

  await expect(canvas).toBeFocused();

  await page.keyboard.press('KeyP');

  await expect(button('Resume patrol')).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(button('Pause')).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(button('Resume patrol')).toBeVisible();

  await page.keyboard.press('Tab');

  await page.keyboard.press('Tab');

  await expect(button('Return to menu')).toBeFocused();

  await page.keyboard.press('Space');

  await expect(status).toContainText('Lantern Harbor menu');

  await expect(canvas).toBeFocused();
}

for (const { width, height, hasTouch } of [
  { width: 1440, height: 900, hasTouch: false },
  { width: 390, height: 844, hasTouch: true },
]) {
  test.describe(`${width} × ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch, isMobile: hasTouch, deviceScaleFactor: hasTouch ? 3 : 1 });

    test('navigates the menu, instructions, patrol and pause with the keyboard', async ({ page }) => {
      await page.goto('./');

      await expect(harborPage(page).canvas).toBeFocused();

      await expectActions(page, menu);

      await instructions(page);

      await pausePatrol(page);

      await resumeAndLeave(page);

      await expectActions(page, menu);
    });
  });
}

test('reaches the game-over debrief and retries with the keyboard', async ({ page }) => {
  test.setTimeout(90_000);

  await page.goto('./');

  const { button, canvas, status } = harborPage(page);

  await expect(canvas).toBeFocused();

  await page.keyboard.press('Enter');

  await expect(status).toContainText('Wave 1 of 3');

  await expect(status).toContainText(/Lights out\. Your patrol ended in wave 1\. Score: 0\./, { timeout: 60_000 });

  await expectActions(page, { 'Retry patrol': [50, 462, 320, 52], 'Back to menu': [50, 529, 320, 52] });

  await page.keyboard.press('Tab');

  await expect(button('Retry patrol')).toBeFocused();

  await page.keyboard.press('Enter');

  await expect(status).toContainText('Wave 1 of 3');

  await expect(canvas).toBeFocused();
});
