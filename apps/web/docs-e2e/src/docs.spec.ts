import { expect, test } from '@playwright/test';

test('serves the guides, contributor setup, API reference, and text indexes', async ({ page, request }) => {
  await page.goto('./');

  await expect(page.getByRole('heading', { name: 'Build games with Pixora' })).toBeVisible();

  await page.getByRole('link', { name: 'Get started' }).click();

  await expect(page.getByRole('heading', { name: 'Installation', level: 1 })).toBeVisible();

  await expect(page.getByText('Pixora 1.0 alpha is not on npm yet.', { exact: false })).toBeVisible();

  await expect(page.getByText('npm install pixora@next pixi.js@^8.24.0', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'build a local tarball' }).click();

  await expect(page.getByRole('heading', { name: 'Contributing', level: 1 })).toBeVisible();

  await expect(page.locator('#build-a-local-tarball')).toBeVisible();

  await page.goto('./guides/first-game/');

  await expect(page.getByRole('heading', { name: 'Use JavaScript' })).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Example with Vite' })).toBeVisible();

  await page.goto('./api/');

  await expect(page.getByRole('heading', { name: 'API reference', level: 1 })).toBeVisible();

  const index = await request.get('./llms.txt');

  await expect(index).toBeOK();

  const text = await index.text();

  expect(text).toContain('# Pixora');
  expect(text).toContain('[Installation]');
  expect(text).toContain('[API reference]');
  expect(text).toContain('/contributing/#build-a-local-tarball');

  const fullIndex = await request.get('./llms-full.txt');

  await expect(fullIndex).toBeOK();

  const fullText = await fullIndex.text();

  expect(fullText).toContain('/contributing/#build-a-local-tarball');
});
