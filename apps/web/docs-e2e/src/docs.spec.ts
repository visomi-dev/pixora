import { expect, test } from '@playwright/test';

test('serves the home page, installation guide, API reference, and text index', async ({ page, request }) => {
  await page.goto('./');

  await expect(page.getByRole('heading', { name: 'Build games with Pixora' })).toBeVisible();

  await page.getByRole('link', { name: 'Get started' }).click();

  await expect(page.getByRole('heading', { name: 'Installation', level: 1 })).toBeVisible();

  await page.goto('./api/');

  await expect(page.getByRole('heading', { name: 'API reference', level: 1 })).toBeVisible();

  const index = await request.get('./llms.txt');

  await expect(index).toBeOK();

  const text = await index.text();

  expect(text).toContain('# Pixora');
  expect(text).toContain('[Installation]');
  expect(text).toContain('[API reference]');
});
