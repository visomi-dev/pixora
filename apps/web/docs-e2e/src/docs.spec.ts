import { expect, type Page, test } from '@playwright/test';

function pairedSamples(page: Page) {
  return page.locator('figure.code:has([data-sample-form], [data-form-choice])');
}

async function expectInlineExportLinks(page: Page, name: string, href: RegExp) {
  const links = await page.locator('main .doc-body').getByRole('link', { name, exact: true }).all();

  expect(links.length).toBeGreaterThan(0);

  for (const link of links) {
    await expect(link).toHaveAttribute('href', href);

    await expect(link).toHaveCSS('text-decoration-style', 'dotted');
  }
}

test('serves the beta install guides, contributor setup, API reference, and text indexes', async ({
  page,
  request,
}) => {
  const betaNotice = 'Pixora 1.0 is in beta. No breaking API changes are planned before 1.0.';
  const installCommand = 'npm install pixora@next pixi.js@^8.24.0';
  const nextTagNotice = 'The next tag installs the latest beta.';

  await page.goto('./');

  await expect(page.getByRole('heading', { name: 'Pixora documentation' })).toBeVisible();

  await expect(page.locator('main .note')).toHaveText(`${betaNotice} ${nextTagNotice}`);

  await expect(page.getByText(installCommand, { exact: true })).toBeVisible();

  await page.getByRole('link', { name: /^Installation.*Install/, exact: false }).click();

  await expect(page.getByRole('heading', { name: 'Installation', level: 1 })).toBeVisible();

  await expect(page.getByText(betaNotice, { exact: true })).toBeVisible();

  await expect(
    page.getByText('The pixora/3d and pixora/sound entries are experimental and can still change.', { exact: true }),
  ).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Install from npm', level: 2, exact: true })).toBeVisible();

  await expect(page.getByText(nextTagNotice, { exact: true })).toBeVisible();

  await expect(page.getByText(installCommand, { exact: true })).toBeVisible();

  await page.locator('footer[aria-label="Documentation links"]').getByRole('link', { name: 'Contributing' }).click();

  await expect(page.getByRole('heading', { name: 'Contributing', level: 1 })).toBeVisible();

  await expect(page.locator('#build-a-local-tarball')).toBeVisible();

  await page.goto('./guides/first-game/');

  await expect(page.getByRole('heading', { name: 'Use JavaScript' })).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Example with Vite' })).toBeVisible();

  await expect(page.locator('pre code').first()).toHaveCSS('font-variant-ligatures', 'none');

  await expect(page.locator('.doc-body p code').first()).toHaveCSS('font-variant-ligatures', 'none');

  await page.goto('./api/');

  await expect(page.getByRole('heading', { name: 'API reference', level: 1 })).toBeVisible();

  const index = await request.get('./llms.txt');

  await expect(index).toBeOK();

  const shortText = await index.text();

  expect(shortText).toContain('# Pixora');
  expect(shortText).toContain('[Installation]');
  expect(shortText).toContain('[Style guide]');
  expect(shortText).toContain('[API reference]');
  expect(shortText).toContain('[Experimental sound]');
  expect(shortText).toContain(`${betaNotice} Install with \`${installCommand}\`.`);

  const fullIndex = await request.get('./llms-full.txt');

  await expect(fullIndex).toBeOK();

  const fullText = await fullIndex.text();

  expect(fullText).toContain(`${betaNotice} Install with \`${installCommand}\`.`);
  expect(fullText).toContain('# Style guide\n');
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

  const layoutSamples = await pairedSamples(other).all();

  expect(layoutSamples.length).toBeGreaterThan(0);

  for (const sample of layoutSamples) {
    await expect(sample.getByRole('button', { name: 'Function', exact: true })).toHaveAttribute('aria-pressed', 'true');
  }

  const homeSample = pairedSamples(page);
  const classButton = homeSample.getByRole('button', { name: 'Class', exact: true });

  await classButton.scrollIntoViewIfNeeded();

  const before = await classButton.boundingBox();

  expect(before!.width).toBeGreaterThanOrEqual(44);

  expect(before!.height).toBeGreaterThanOrEqual(44);

  await classButton.click();

  await expect(classButton).toHaveAttribute('aria-pressed', 'true');

  const after = await classButton.boundingBox();

  expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);

  for (const sample of [homeSample, ...layoutSamples]) {
    await expect(sample.getByRole('button', { name: 'Class', exact: true })).toHaveAttribute('aria-pressed', 'true');

    await expect(sample.locator('[data-sample-form="class"]')).toBeVisible();

    await expect(sample.locator('[data-sample-form="function"]')).toBeHidden();
  }
  const codeBlock = homeSample.locator('[data-sample-form="class"] pre code');

  await homeSample.getByRole('button', { name: 'Copy', exact: true }).click();

  await expect(page.locator('[data-copy-status]')).toHaveText('Code copied to clipboard.');

  const code = await codeBlock.textContent();

  await expect(page.locator('html')).toHaveAttribute('data-copied-code', code!.trimEnd());

  await page.goto('./guides/objects/#function-definition');

  await expect(page.locator('[data-sample-form="class"]')).toBeVisible();

  await page.reload();

  await expect(page.getByRole('button', { name: 'Class', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await other.close();
});

test('shows a legible logotype in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });

  await page.emulateMedia({ colorScheme: 'light' });

  await page.goto('./');

  const home = page.getByRole('banner').getByRole('link', { name: 'Pixora Docs' });
  const logotypes = page.getByRole('img', { name: 'Pixora', exact: true });

  await expect(home).toBeVisible();

  await expect(logotypes).toHaveCount(2);

  const marks = await logotypes.all();

  for (const [colorScheme, filter] of [
    ['light', 'none'],
    ['dark', 'invert(1)'],
  ] as const) {
    await page.emulateMedia({ colorScheme });

    for (const logotype of marks) {
      await expect(logotype).toHaveCSS('filter', filter);

      await expect(logotype).not.toHaveJSProperty('naturalWidth', 0);
    }
  }

  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);

  expect(pageWidth).toBe(360);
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

  const unmatched = '<em>No Match</em>';

  await input.fill(unmatched);

  await expect(search.getByRole('status')).toHaveText(
    `Nothing matches “${unmatched}”. Try a class name such as Button, or a topic such as layout.`,
  );

  await expect(search.getByRole('status').locator('em')).toHaveCount(0);

  await input.press('Escape');

  await expect(search).toBeHidden();

  await expect(opener).toBeFocused();
});

test('shows guides in navigation order when search is empty or cleared', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto('./api/');

  await page.getByRole('button', { name: 'Search the docs' }).click();

  const search = page.getByRole('dialog', { name: 'Search documentation' });
  const input = search.getByRole('combobox');
  const options = search.getByRole('listbox').getByRole('option');
  const navigation = page.locator('#menu-panel-guides a[href*="/guides/"]');
  const navigationTitles = await navigation.allTextContents();
  const titles = navigationTitles.map((title) => title.trim());

  await expect(input).toHaveValue('');

  await expect(input).toHaveAttribute('aria-expanded', 'true');

  await expect(options.locator('span')).toHaveText(titles);

  await expect(options.locator('em')).toHaveText(titles.map(() => 'Guide'));

  await expect(options.locator('small')).toHaveText(titles.map(() => /\S/));

  await expect(options.first().locator('small')).toHaveText('Install the Pixora beta in a web project.');

  await input.fill('Button');

  await expect(options.first()).toContainText('Button');

  await input.fill('');

  await expect(options.locator('span')).toHaveText(titles);

  await expect(search.getByRole('status', { includeHidden: true })).toBeEmpty();

  await input.press('ArrowDown');

  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');

  await input.press('Enter');

  await expect(page).toHaveURL(/guides\/first-game\/$/);

  await page.getByRole('button', { name: 'Search the docs' }).click();

  await options.first().click();

  await expect(page).toHaveURL(/guides\/installation\/$/);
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

  await page.getByRole('link', { name: 'Next Style guide' }).click();

  await expect(page.getByRole('heading', { name: 'Style guide', level: 1 })).toBeVisible();
});

test('fits every layout breakpoint across the page kinds', async ({ page }) => {
  for (const route of [
    '',
    'guides/layout/',
    'guides/style-guide/',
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
    'Sound',
  ]);

  await expect(page.locator('main .area > h2 + p')).toHaveText([
    'Start the game, size its viewport, and pick a renderer.',
    'Hold state and react when it changes.',
    'Things on screen, their inputs, and what they own.',
    'Run code when an object or scene starts, updates, or ends.',
    'Screens, overlays, and moving between them.',
    'Keyboard, pointer, touch, motion, and typed messages.',
    'Place HUDs and menus, and draw simple controls.',
    'Load textures and fonts, and animate values.',
    'Share services across the app and each scene.',
    'Experimental. Import these from pixora/3d.',
    'Experimental. Play effects and music. Import these from pixora/sound.',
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

    await expect(page.locator('main .doc-body > h2').first()).toHaveText('Options');

    await expect(page.getByRole('heading', { name: 'Definition', exact: true })).toHaveCount(0);

    await expect(page.getByRole('link', { name: 'read-only signal', exact: true })).toHaveAttribute(
      'href',
      /api\/interfaces\/ReadonlySignal\/$/,
    );

    await expect(page.getByText('All fields are optional.', { exact: false })).toHaveCount(1);

    await expect(page.locator('main .members .flag')).toHaveCount(0);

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

test('documents sound exports and shows both sound guide sample forms', async ({ page }) => {
  const exports = [
    ['provideSound', 'functions', ''],
    ['SoundMixer', 'classes', ''],
    ['injectSound', 'functions', ''],
    ['SoundPlayer', 'type-aliases', 'type '],
    ['SoundPlayback', 'type-aliases', 'type '],
    ['SoundOptions', 'type-aliases', 'type '],
  ] as const;

  await page.goto('./api/');

  await expect(page.getByRole('region', { name: 'Sound', exact: true }).locator('a code')).toHaveText(
    exports.map(([name]) => name),
  );

  for (const [name, path, type] of exports) {
    await page.goto(`./api/sound/${path}/${name}/`);

    await expect(page.locator('figure.import pre code')).toHaveText(`import ${type}{ ${name} } from 'pixora/sound';`);

    await expect(page.getByText('Experimental.', { exact: true })).toBeVisible();
  }

  await page.goto('./guides/sound/#function-definition');

  await expect(page.getByRole('heading', { name: 'Experimental sound', level: 1 })).toBeVisible();

  await expect(page.locator('[data-sample-form="function"]')).toBeVisible();

  await page.getByRole('button', { name: 'Class', exact: true }).click();

  await expect(page.locator('[data-sample-form="class"]')).toBeVisible();
});

test('documents parameterized constructors and keeps empty-constructor anchors', async ({ page }) => {
  await page.goto('./api/classes/Button/#constructor');

  await expect(page.locator('main .doc-body > h2').first()).toHaveText('Inputs');

  await expect(page.getByRole('heading', { name: 'Signature', exact: true })).toHaveCount(0);

  await expect(page.getByRole('heading', { name: 'Remarks', exact: true })).toHaveCount(0);

  await expect(page.locator('#constructor')).toHaveCount(1);

  await expect(page.locator('#constructors')).toHaveCount(1);

  await page.goto('./api/classes/GameObject/');

  await expect(page.getByRole('heading', { name: 'Signature', exact: true })).toBeVisible();

  await expect(page.locator('main .sig')).toContainText('(display: Display)');

  await expect(page.locator('#constructor')).toHaveCount(1);
});

test('shows defaults once and uses the required input color in both themes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });

  await page.goto('./api/classes/Button/');

  const width = page.locator('#width');
  const required = page.locator('#label .flag');

  await expect(width.locator('.flag')).toHaveText('Default 160');

  await expect(width.locator('dd')).toHaveText('Intrinsic and standalone width in logical units.');

  await expect(page.locator('#pressedfill .flag')).toHaveText('Default 0x152438');

  await expect(page.locator('#pressedfill dd')).toHaveText('Fill while pressed.');

  await expect(page.locator('#disabled .flag')).toHaveText('Default false');

  await expect(page.locator('#disabled dd')).toHaveText(
    'Blocks activation, skips the button in Tab order, and changes the cursor and fill.',
  );

  await expect(page.locator('#accessiblename dd')).toContainText(
    'Supply a descriptive name for an icon such as “×”. Defaults to the current label.',
  );

  await expect(page.locator('#textstyle dd')).toHaveText('Caption style.');

  await expect(required).toHaveText('Required');

  await expect(required).toHaveCSS('color', 'rgb(155, 47, 115)');

  await page.emulateMedia({ colorScheme: 'dark' });

  await expect(required).toHaveCSS('color', 'rgb(240, 163, 217)');
});

test('links exact inline exports in guide prose with a dotted underline', async ({ page }) => {
  await page.goto('./guides/layout/');

  await expectInlineExportLinks(page, 'Layout', /api\/type-aliases\/Layout\/$/);

  const buttonHref = /api\/classes\/Button\/$/;

  await expectInlineExportLinks(page, 'Button', buttonHref);

  await expect(page.locator('main .doc-body pre a')).toHaveCount(0);

  await page.goto('./guides/input-and-events/#navigate-buttons');

  await expect(page.getByText(/Tab and Shift\+Tab still move between the game and the surrounding page/)).toBeVisible();

  await expectInlineExportLinks(page, 'Button', buttonHref);

  await page
    .locator('main .doc-body p')
    .filter({ hasText: 'Tab and Shift+Tab move between enabled' })
    .getByRole('link', { name: 'Button', exact: true })
    .first()
    .click();

  await expect(page).toHaveURL(buttonHref);

  await expect(page.getByText(/Tab continues into the surrounding page/)).toBeVisible();
});

test('keeps referenced types accessible by URL and out of discovery', async ({ page, request }) => {
  const index = await request.get('./search-index.json');

  await expect(index).toBeOK();

  const body: unknown = await index.json();
  const entries = body as { t: string }[];
  const titles = entries.map(({ t }) => t);

  expect(titles).toContain('Layout');
  expect(titles).not.toContain('LayoutParent');

  await page.goto('./api/Referenced-types/index/');

  await expect(page.getByRole('link', { name: 'LayoutParent', exact: true })).toHaveCount(0);

  await page.goto('./api/3d/index/');

  await expect(page.getByRole('link', { name: 'Referenced types', exact: true })).toHaveCount(0);

  await page.goto('./api/Referenced-types/type-aliases/LayoutParent/');

  await expect(page.getByRole('heading', { level: 1 })).toContainText('LayoutParent');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 800 } });

  test('offers native navigation and both labelled samples', async ({ page }) => {
    await page.goto('./guides/layout/#class-definition');

    await expect(page.getByRole('button', { name: /Search the docs|Dark theme|Copy|^Class$|^Function$/ })).toHaveCount(
      0,
    );

    const samples = await pairedSamples(page).all();

    expect(samples.length).toBeGreaterThan(0);

    for (const sample of samples) {
      await expect(
        sample.locator('[data-sample-form="function"]').getByText('Function definition', { exact: true }),
      ).toBeVisible();

      await expect(
        sample.locator('[data-sample-form="class"]').getByText('Class definition', { exact: true }),
      ).toBeVisible();
    }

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
