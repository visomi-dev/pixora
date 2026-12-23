import { expect, test } from '@playwright/test';

test('serves the guides, contributor setup, API reference, and text indexes', async ({ page, request }) => {
  const alphaNotice = 'Pixora 1.0 is in alpha. Its API can still change.';
  const installCommand = 'npm install pixora@next pixi.js@^8.24.0';

  await page.goto('./');

  await expect(page.getByRole('heading', { name: 'Build games with Pixora' })).toBeVisible();

  const notice = page.locator('.alpha-notice');

  await expect(notice).toContainText(alphaNotice);

  await notice.getByRole('link', { name: 'Install from npm' }).click();

  await expect(page.getByRole('heading', { name: 'Installation', level: 1 })).toBeVisible();

  await expect(page.getByText(alphaNotice, { exact: true })).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Install from npm', level: 2, exact: true })).toBeVisible();

  await expect(page.getByText(/^The current release on npm is \d+\.\d+\.\d+-alpha\.\d+\.$/)).toBeVisible();

  await expect(page.getByText(installCommand, { exact: true })).toBeVisible();

  await page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Contributing' }).click();

  await expect(page.getByRole('heading', { name: 'Contributing', level: 1 })).toBeVisible();

  await expect(page.locator('#build-a-local-tarball')).toBeVisible();

  await page.goto('./guides/first-game/');

  await expect(page.getByRole('heading', { name: 'Use JavaScript' })).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Example with Vite' })).toBeVisible();

  await expect(page.locator('pre code').first()).toHaveCSS('font-variant-ligatures', 'none');

  await expect(page.locator('.prose-docs :not(pre) > code').first()).toHaveCSS('font-variant-ligatures', 'none');

  await page.goto('./api/');

  await expect(page.getByRole('heading', { name: 'API reference', level: 1 })).toBeVisible();

  await page.getByRole('link', { name: 'sound', exact: true }).click();

  await expect(page.getByRole('link', { name: 'SoundMixer', exact: true })).toBeVisible();

  await expect(page.getByRole('link', { name: 'provideSound', exact: true })).toBeVisible();

  await expect(page.getByRole('link', { name: 'injectSound', exact: true })).toBeVisible();

  await expect(page.getByRole('link', { name: 'SoundPlayer', exact: true })).toBeVisible();

  await expect(page.getByRole('link', { name: 'SoundPlayback', exact: true })).toBeVisible();

  await expect(page.getByRole('link', { name: 'SoundOptions', exact: true })).toBeVisible();

  const index = await request.get('./llms.txt');

  await expect(index).toBeOK();

  const text = await index.text();

  expect(text).toContain('# Pixora');
  expect(text).toContain('[Installation]');
  expect(text).toContain('[API reference]');
  expect(text).toContain('[Experimental sound]');
  expect(text).toContain(`${alphaNotice} Install with \`${installCommand}\`.`);

  const fullIndex = await request.get('./llms-full.txt');

  await expect(fullIndex).toBeOK();

  const fullText = await fullIndex.text();

  expect(fullText).toContain(`${alphaNotice} Install with \`${installCommand}\`.`);
});

test('fills the home hero with the harbor at phone, tablet, and desktop widths', async ({ page }) => {
  await page.goto('./');

  const hero = page.getByRole('region', { name: 'Build games with Pixora' });
  const harbor = hero.locator('.docs-harbor');

  for (const width of [390, 768, 928, 1920]) {
    await page.setViewportSize({ width, height: 900 });

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const heroBox = await hero.boundingBox();
    const harborBox = await harbor.boundingBox();

    expect(scrollWidth).toBe(width);
    expect(harborBox).toMatchObject({ x: 0, width, y: heroBox!.y });
  }
});

test('keeps the Start group in the directory and sidebar while the home shows the other groups', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto('./');

  const homeGuides = page.getByRole('region', { name: 'Guides', exact: true });
  const groups = ['Core ideas', 'Build your game', 'Go further'];

  await expect(homeGuides.getByRole('heading', { level: 3 })).toHaveText(groups);

  await homeGuides.getByRole('link', { name: 'All guides' }).click();

  await expect(page.getByRole('region', { name: 'Browse by topic' }).getByRole('heading', { level: 3 })).toHaveText([
    'Start',
    ...groups,
  ]);

  await expect(
    page.getByRole('navigation', { name: 'Documentation' }).getByText('Start', { exact: true }),
  ).toBeVisible();
});

test('follows the reading path and jumps to a guide heading on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });

  await page.goto('./');

  const start = page.getByRole('region', { name: 'Start here' });
  const steps = start.getByRole('link');

  await expect(steps).toHaveCount(3);

  await expect(steps.nth(0)).toHaveAccessibleName(/^Installation/);

  await expect(steps.nth(1)).toHaveAccessibleName(/^First game/);

  await expect(steps.nth(2)).toHaveAccessibleName(/^Signals/);

  await steps.nth(0).click();

  const sequence = page.getByRole('navigation', { name: 'Guide sequence' });

  await sequence.getByRole('link', { name: 'Next First game' }).click();

  await expect(page.getByRole('heading', { name: 'First game', level: 1 })).toBeVisible();

  await expect(page.getByText('Start · 2 of 2')).toBeVisible();

  await expect(sequence.getByRole('link', { name: 'Previous Installation' })).toBeVisible();

  const outline = page.getByRole('navigation', { name: 'On this page' });

  await expect(outline).toBeHidden();

  await page.locator('.reader-outline-mobile summary').click();

  await outline.getByRole('link', { name: 'Example with Vite' }).click();

  await expect(page).toHaveURL(/#example-with-vite$/);

  await sequence.getByRole('link', { name: 'Next Signals' }).click();

  await expect(page.getByRole('heading', { name: 'Signals', level: 1 })).toBeVisible();

  await expect(page.getByText('Core ideas · 1 of 3')).toBeVisible();
});
