import { expect, test } from '@playwright/test';

test('serves the guides, contributor setup, API reference, and text indexes', async ({ page, request }) => {
  await page.goto('./');

  await expect(page.getByRole('heading', { name: 'Pixora documentation' })).toBeVisible();

  await page.getByRole('link', { name: /^Installation.*Install/, exact: false }).click();

  await expect(page.getByRole('heading', { name: 'Installation', level: 1 })).toBeVisible();

  await expect(page.getByText('npm install pixora@next pixi.js@^8.24.0', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'build a local tarball' }).click();

  await expect(page.getByRole('heading', { name: 'Contributing', level: 1 })).toBeVisible();

  await expect(page.locator('#build-a-local-tarball')).toBeVisible();

  await page.goto('./guides/first-game/');

  await expect(page.getByRole('heading', { name: 'Use JavaScript' })).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Example with Vite' })).toBeVisible();

  await expect(page.locator('pre code').first()).toHaveCSS('font-variant-ligatures', 'none');

  await expect(page.locator('.doc-body p code').first()).toHaveCSS('font-variant-ligatures', 'none');

  const index = await request.get('./llms.txt');

  await expect(index).toBeOK();

  const shortText = await index.text();

  expect(shortText).toContain('[API reference]');

  const fullIndex = await request.get('./llms-full.txt');

  await expect(fullIndex).toBeOK();

  const fullText = await fullIndex.text();

  expect(fullText).toContain('/contributing/#build-a-local-tarball');
  expect(fullText).toContain('### Function definition\n\n```ts');
  expect(fullText).toContain('### Class definition\n\n```ts');
});

test('keeps the selector position, shows and copies the selected form across docs and tabs', async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  const other = await context.newPage();

  await page.addInitScript(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      value: async (code: string) => {
        document.documentElement.dataset['copiedCode'] = code;
      },
    });
  });

  await page.goto('./');

  await other.goto('./guides/layout/');

  await expect(other.getByRole('button', { name: 'Function', exact: true })).toHaveAttribute('aria-pressed', 'true');

  const classButton = page.getByRole('button', { name: 'Class', exact: true });

  await classButton.scrollIntoViewIfNeeded();

  const before = await classButton.boundingBox();

  expect(before!.width).toBeGreaterThanOrEqual(44);

  expect(before!.height).toBeGreaterThanOrEqual(44);

  await classButton.click();

  await expect(classButton).toHaveAttribute('aria-pressed', 'true');

  const after = await classButton.boundingBox();

  expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);

  await expect(other.getByRole('button', { name: 'Class', exact: true })).toHaveAttribute('aria-pressed', 'true');

  for (const tab of [page, other]) {
    await expect(tab.locator('[data-sample-form="class"]')).toBeVisible();

    await expect(tab.locator('[data-sample-form="function"]')).toBeHidden();
  }
  const sample = page.locator('[data-sample-form="class"] pre code');

  await page.locator('figure').filter({ has: sample }).getByRole('button', { name: 'Copy', exact: true }).click();

  await expect(page.locator('[data-copy-status]')).toHaveText('Code copied to clipboard.');

  const code = await sample.textContent();

  await expect(page.locator('html')).toHaveAttribute('data-copied-code', code!.trimEnd());

  await page.goto('./guides/objects/#function-definition');

  await expect(page.locator('[data-sample-form="class"]')).toBeVisible();

  await page.reload();

  await expect(page.getByRole('button', { name: 'Class', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await other.close();
});

test('searches guide headings and API by keyboard and pointer', async ({ page }) => {
  await page.goto('./');

  await page.keyboard.press('/');

  const search = page.getByRole('dialog', { name: 'Search documentation' });
  const input = search.getByRole('combobox');

  await expect(input).toBeFocused();

  await input.fill('example with vite');

  await expect(search.getByRole('option').first()).toContainText('Example with Vite');

  await input.press('Enter');

  await expect(page).toHaveURL(/guides\/first-game\/#example-with-vite$/);

  await page.keyboard.press('Control+k');

  await input.fill('Button');

  await expect(search.getByRole('option').first()).toContainText('Button');

  await input.press('ArrowDown');

  await expect(input).toHaveAttribute('aria-activedescendant', 'search-result-1');

  await input.press('ArrowUp');

  await expect(input).toHaveAttribute('aria-activedescendant', 'search-result-0');

  await search.getByRole('option').first().click();

  await expect(page).toHaveURL(/api\/classes\/Button\/$/);

  const opener = page.getByRole('button', { name: 'Search the docs' });

  await opener.click();

  await input.fill('no-docs-match-1234');

  await expect(search.getByRole('status')).toHaveText('No results found.');

  await input.press('Escape');

  await expect(search).toBeHidden();

  await expect(opener).toBeFocused();
});

test('loads the index on demand and recovers from a failed request', async ({ page }) => {
  let requests = 0;

  await page.route('**/search-index.json', (route) => {
    requests++;

    return requests === 1 ? route.abort() : route.continue();
  });

  await page.goto('./');

  expect(requests).toBe(0);
  const opener = page.getByRole('button', { name: 'Search the docs' });

  await opener.click();

  const search = page.getByRole('dialog', { name: 'Search documentation' });

  await expect(search.getByRole('status')).toContainText('Search could not load');

  await page.keyboard.press('Escape');

  await opener.click();

  await search.getByRole('combobox').fill('signals');

  await expect(search.getByRole('option').first()).toContainText('Signals');

  expect(requests).toBe(2);
});

test('opens the phone menu, switches tabs, restores focus and follows the outline', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });

  await page.goto('./guides/first-game/');

  const opener = page.getByRole('button', { name: 'Open the docs menu' });

  await opener.click();

  const menu = page.getByRole('dialog', { name: 'Docs menu' });

  await expect(menu.getByRole('button', { name: 'Close menu' })).toBeFocused();

  const guides = menu.getByRole('tab', { name: 'Guides' });
  const api = menu.getByRole('tab', { name: 'API reference' });

  await expect(guides).toHaveAttribute('aria-selected', 'true');

  await guides.focus();

  await page.keyboard.press('ArrowRight');

  await expect(api).toBeFocused();

  await expect(api).toHaveAttribute('aria-selected', 'true');

  await expect(menu.getByRole('link', { name: 'All exports' })).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(menu).toBeHidden();

  await expect(opener).toBeFocused();

  await page.getByText('On this page', { exact: true }).filter({ visible: true }).click();

  await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Example with Vite' }).click();

  await expect(page).toHaveURL(/#example-with-vite$/);

  await expect(page.locator('[data-current-heading]')).toHaveText('Example with Vite');

  await page.getByRole('link', { name: 'Next Signals' }).click();

  await expect(page.getByRole('heading', { name: 'Signals', level: 1 })).toBeVisible();
});

test('fits every layout breakpoint across the page kinds', async ({ page }) => {
  for (const route of [
    '',
    'guides/layout/',
    'api/',
    'api/classes/Button/',
    'api/type-aliases/LayoutItemOptions/',
    'game/',
    'beacon/',
    'shared-world/',
  ]) {
    await page.goto(`./${route}`);

    for (const width of [320, 360, 390, 768, 960, 1200, 1440]) {
      await page.setViewportSize({ width, height: 800 });

      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

      expect(scrollWidth, route).toBe(width);
    }
  }
});

test('groups API exports and renders real Layout fields and service aliases', async ({ page }) => {
  await page.goto('./api/');

  await expect(page.locator('main .area > h2')).toHaveText([
    'App',
    'Signals',
    'Game objects',
    'Lifecycle',
    'Scenes',
    'Input and events',
    'Layout and UI',
    'Assets and animation',
    'Dependency injection',
    '3D',
  ]);

  await expect(
    page.locator('main .area a').filter({ has: page.locator('code', { hasText: /^Viewport$/ }) }),
  ).toHaveCount(1);

  const common = ['align', 'direction', 'gap', 'justify', 'padding'];

  for (const [name, fields] of [
    ['LayoutItemOptions', [...common, 'anchor', 'height', 'offset', 'width']],
    ['LayoutRootOptions', [...common, 'bounds', 'snap']],
  ] as const) {
    await page.goto(`./api/type-aliases/${name}/`);

    for (const field of fields) {
      const row = page.locator(`#${field}`);

      await expect(row.locator('dt')).toContainText(field);

      await expect(row.locator('.mtype')).toHaveText(/\S/);

      await expect(row.locator('.mtype')).not.toContainText('ReadonlySignal');

      await expect(row.locator('dd')).toHaveText(/\S/);
    }

    await expect(page.locator('#direction .mtype')).toHaveText(/anchor.*row.*column/);
  }

  await page.goto('./api/variables/Viewport/');

  await expect(page).toHaveURL(/api\/type-aliases\/Viewport\/$/);

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Service');

  await page.goto('./api/3d/classes/View3D/');

  await expect(page.getByText('Experimental.', { exact: true })).toBeVisible();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 800 } });

  test('offers native navigation and both labelled samples', async ({ page }) => {
    await page.goto('./guides/layout/#class-definition');

    await expect(page.getByRole('button', { name: /Search the docs|Dark theme|Copy|^Class$|^Function$/ })).toHaveCount(
      0,
    );

    await expect(page.getByText('Function definition', { exact: true })).toBeVisible();

    await expect(page.getByText('Class definition', { exact: true })).toBeVisible();

    await page.getByText('Browse documentation', { exact: true }).click();

    await expect(page.getByRole('link', { name: 'Overview' })).toBeVisible();

    await page.getByText('On this page', { exact: true }).filter({ visible: true }).click();

    await page
      .getByRole('navigation', { name: 'On this page' })
      .getByRole('link', { name: 'Change layout at runtime' })
      .click();

    await expect(page).toHaveURL(/#change-layout-at-runtime$/);

    for (const [path, message] of [
      ['game/', 'Enable JavaScript to play Lantern Harbor.'],
      ['beacon/', 'Enable JavaScript to start the 3D demo.'],
      ['shared-world/', 'Enable JavaScript to join the shared world.'],
    ] as const) {
      await page.goto(`./${path}`);

      const fallback = page.locator('main noscript p');

      await expect(fallback).toHaveText(message);

      await expect(fallback).toBeVisible();
    }
  });
});
