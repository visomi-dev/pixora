import { expect, test } from '@playwright/test';

test('shows the install commands and links to the docs and game', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Build web games with PixiJS' })).toBeVisible();

  await expect(page.getByText('pnpm add pixora pixi.js', { exact: true })).toBeVisible();

  await expect(page.getByText('pnpm add pixora@next pixi.js', { exact: true })).toBeVisible();

  await expect(page.getByRole('link', { name: 'Play Lantern Harbor' })).toHaveAttribute('href', '/play/');

  const harbor = page.getByRole('img', { name: 'A lighthouse overlooking a moonlit harbor' });

  await expect(harbor).toBeVisible();

  await expect(harbor).toHaveJSProperty('complete', true);

  await expect(harbor).not.toHaveJSProperty('naturalWidth', 0);

  await page.getByRole('link', { name: 'Build your first game' }).click();

  await expect(page).toHaveURL(/\/docs\/guides\/first-game\/$/);

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
