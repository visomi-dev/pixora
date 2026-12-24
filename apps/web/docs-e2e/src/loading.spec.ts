import { expect, test } from '@playwright/test';

test('shows the Pixora mark while the beacon loads and offers the button again after a failure', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route('**/*.gltf', async (route) => {
    await held;

    await route.abort();
  });

  await page.goto('./beacon/');

  const mark = page.locator('[data-loader]');
  const start = page.getByRole('button', { name: 'Start 3D demo' });

  await expect(mark).toBeHidden();

  await start.click();

  await expect(page.locator('[data-status]')).toHaveText('Loading beacon…');

  await expect(mark).toHaveCSS('opacity', '1');

  await expect(mark).toHaveCSS('mask-image', /pixora-loader-smil/);

  await expect(start).toBeHidden();

  release();

  await expect(page.locator('[data-status]')).toHaveText('The 3D demo could not start.');

  await expect(mark).toBeHidden();

  await expect(start).toBeVisible();
});
