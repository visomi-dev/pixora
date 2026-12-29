import { expect, test } from '@playwright/test';

import { harborPage } from './fixtures/harbor-page';

test('announces loading while WebAssembly is in flight, then focuses the game', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route('**/lantern-harbor.wasm', async (route) => {
    await held;

    await route.continue();
  });

  try {
    await page.goto('./');

    const { status, button } = harborPage(page);

    await expect(status).toHaveText('Opening Lantern Harbor…');

    await expect(status).toBeVisible();

    await expect(button('Start patrol')).toHaveCount(0);
  } finally {
    release();
  }

  const { canvas, status, button } = harborPage(page);

  await expect(page).toHaveTitle('Lantern Harbor');

  await expect(status).toContainText('Lantern Harbor menu');

  await expect(canvas).toBeFocused();

  await expect(button('Start patrol')).toBeVisible();
});
