import { expect, test, type CDPSession } from '@playwright/test';

const locales = {
  es: {
    heading: 'Dibuja con PixiJS. Arma el juego con Pixora.',
    title: 'Pixora · Framework de TypeScript para juegos con PixiJS',
    language: 'Español',
    alternate: 'English',
    alternateLocale: 'en',
    guide: 'Crea tu primer juego',
    play: 'Juega Lantern Harbor',
    install: 'Instálalo hoy desde npm',
    note: 'Código abierto con licencia MIT. La 1.0 está en beta.',
    installDetail:
      'Pixora 1.0 está en beta. No se prevén cambios incompatibles en la API antes de 1.0. Las API de 3D y sonido son experimentales y aún pueden cambiar. Instálalo con PixiJS 8.',
    productionQuestion: '¿Ya puedo usarlo en un juego en producción?',
    productionAnswer: 'Es una beta. Fija la versión exacta de Pixora y prueba tu juego antes de cada actualización.',
    copy: 'Copiar',
    copied: 'Copiado',
  },
  en: {
    heading: 'Draw with PixiJS. Build the game with Pixora.',
    title: 'Pixora · TypeScript framework for PixiJS games',
    language: 'English',
    alternate: 'Español',
    alternateLocale: 'es',
    guide: 'Build your first game',
    play: 'Play Lantern Harbor',
    install: 'Install it today from npm',
    note: 'Open source under the MIT license. 1.0 is in beta.',
    installDetail:
      'Pixora 1.0 is in beta. No breaking API changes are planned before 1.0. The experimental 3D and sound APIs can still change. Install it with PixiJS 8.',
    productionQuestion: 'Can I use it in a production game yet?',
    productionAnswer: 'It is a beta. Pin the exact Pixora version and test your game before each update.',
    copy: 'Copy',
    copied: 'Copied',
  },
};

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });

for (const locale of ['es', 'en'] as const) {
  test(`renders Puerto and its metadata at 360 px in ${locale}`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 360, height: 740 });

    const errors: string[] = [];
    const external: string[] = [];

    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });
    page.on('request', (request) => {
      if (new URL(request.url()).origin !== baseURL) {
        external.push(request.url());
      }
    });

    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (event) => {
        document.documentElement.dataset['cspViolation'] = event.violatedDirective;
      });
    });

    const copy = locales[locale];

    await page.goto(`/${locale}/?from=example`);

    await expect(page.getByRole('heading', { name: copy.heading, level: 1 })).toBeVisible();

    await expect(page.getByRole('link', { name: copy.guide }).first()).toHaveAttribute(
      'href',
      '/docs/guides/first-game/',
    );

    await expect(page.getByRole('link', { name: copy.play }).first()).toHaveAttribute('href', '/play/');

    await expect(page.getByRole('link', { name: 'llms.txt' })).toHaveAttribute('href', '/docs/llms.txt');

    await expect(
      page.getByText(/git clone https:\/\/github\.com\/visomi-dev\/pixora|pnpm nx serve web-lantern-harbor/),
    ).toHaveCount(0);

    await expect(page).toHaveTitle(copy.title);

    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', `https://pixora.visomi.dev/${locale}/`);

    await expect(page.locator('link[hreflang=x-default]')).toHaveAttribute('href', 'https://pixora.visomi.dev/en/');

    const socialImage = `https://pixora.visomi.dev/art/social-${locale}.jpg`;

    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', socialImage);

    await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute('content', 'image/jpeg');

    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', socialImage);

    const socialResponse = await page.request.get(`/art/social-${locale}.jpg`);

    expect(socialResponse.ok()).toBe(true);
    expect(socialResponse.headers()['content-type']).toBe('image/jpeg');

    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');

    const description = await page.locator('meta[name=description]').getAttribute('content');

    expect(description?.length).toBeLessThan(160);

    const harbor = page.locator('[data-scene=harbor]');
    const stage = page.locator('[data-scene=signals]');

    await expect(harbor).toHaveAttribute('data-ready', '');

    await expect(page.locator('.hud')).toBeInViewport({ ratio: 1 });

    await stage.scrollIntoViewIfNeeded();

    await expect(stage).toHaveAttribute('data-ready', '');

    await expect(harbor).toHaveAttribute('data-running', 'false');

    await expect(page.locator('html')).not.toHaveAttribute('data-csp-violation', /.+/);

    await page.evaluate(() => document.fonts.ready);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

    expect(scrollWidth).toBe(360);
    const undersized = await page.locator('a, button, input[type=range], summary').evaluateAll((controls) =>
      controls.flatMap((element) => {
        const bounds = element.getBoundingClientRect();

        return bounds.width && bounds.height && (bounds.width < 44 || bounds.height < 44)
          ? [element.textContent?.trim() || element.getAttribute('aria-label')]
          : [];
      }),
    );

    expect(undersized).toEqual([]);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);

    await expect(page.getByRole('link', { name: copy.language })).toHaveAttribute('aria-current', 'page');

    await page.getByRole('link', { name: copy.alternate }).click();

    await expect(page).toHaveURL(`/${copy.alternateLocale}/?from=example`);
  });

  test.describe(`header mark in ${locale}`, () => {
    // Starting WebGL can block the page for seconds under software rendering, and the header needs no scripts.
    test.use({ javaScriptEnabled: false });

    test(`shows the Pixora mark that fits the header in ${locale}`, async ({ page }) => {
      await page.goto(`/${locale}/`);

      const header = page.getByRole('banner');
      const logo = header.getByRole('link', { name: 'Pixora', exact: true });
      const mark = logo.getByRole('img');

      for (const [width, file] of [
        [360, /isotype-dark/],
        [430, /logotype-dark/],
        [1440, /logotype-dark/],
      ] as const) {
        await page.setViewportSize({ width, height: 844 });

        await expect.poll(() => mark.evaluate((image: HTMLImageElement) => image.currentSrc)).toMatch(file);

        await expect(mark).not.toHaveJSProperty('naturalWidth', 0);

        await expect(header).toHaveJSProperty('offsetHeight', 76);

        const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);

        expect(pageWidth).toBe(width);
      }

      await expect(logo).toHaveAttribute('href', `/${locale}/`);

      await expect(page.getByRole('contentinfo').getByRole('img', { name: 'Pixora' })).toBeVisible();
    });
  });

  test(`shows the beta copy and copies the npm install command on narrow phones in ${locale}`, async ({ page }) => {
    const copy = locales[locale];
    const command = 'npm install pixora@next pixi.js@^8.24.0';

    await page.addInitScript(() => {
      Object.defineProperty(navigator.clipboard, 'writeText', {
        value: async (text: string) => {
          document.documentElement.dataset['copiedCommand'] = text;
        },
      });
    });

    await page.goto(`/${locale}/`);

    const heading = page.getByRole('heading', { name: copy.install });
    const panel = page.locator('figure').filter({ has: page.locator('#commands') });
    const snippet = panel.locator('pre');
    const betaCopy = [copy.note, copy.installDetail, copy.productionAnswer].map((value) =>
      page.getByText(value, { exact: true }),
    );

    await expect(heading).toBeVisible();

    await page.getByText(copy.productionQuestion, { exact: true }).click();

    await expect(snippet).toHaveText(command);

    await page.evaluate(() => document.fonts.ready);

    for (const width of [320, 375, 390]) {
      await page.setViewportSize({ width, height: 844 });

      for (const paragraph of betaCopy) {
        await paragraph.scrollIntoViewIfNeeded();

        await expect(paragraph).toBeInViewport({ ratio: 1 });

        const linesFit = await paragraph.evaluate((element) => {
          const range = document.createRange();

          range.selectNodeContents(element);

          const bounds = element.getBoundingClientRect();
          const left = Math.max(0, bounds.left) - 1;
          const right = Math.min(window.innerWidth, bounds.right) + 1;

          return [...range.getClientRects()].every((line) => line.left >= left && line.right <= right);
        });

        expect(linesFit).toBe(true);
      }

      await snippet.scrollIntoViewIfNeeded();

      await expect(snippet).toBeInViewport({ ratio: 1 });

      const { scrollWidth, clientWidth } = await snippet.evaluate((element) => ({
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      }));
      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);

      expect(scrollWidth).toBe(clientWidth);
      expect(pageWidth).toBe(width);
    }

    await panel.getByRole('button', { name: copy.copy }).click();

    await expect(panel.getByRole('status')).toHaveText(copy.copied);

    await expect(page.locator('html')).toHaveAttribute('data-copied-command', command);
  });
}

test('calls the ship nave on the Spanish landing page', async ({ page }) => {
  await page.goto('/es/');

  await expect(page.locator('.hud span')).toHaveText('Mueve la nave y toca para disparar');

  const markup = await page.content();

  expect(markup).not.toMatch(/barco/i);
});

for (const locale of ['es', 'en'] as const) {
  test(`keeps header spacing and touch targets on narrow phones in ${locale}`, async ({ page }) => {
    await page.goto(`/${locale}/`);

    await page.evaluate(() => document.fonts.ready);

    for (const viewportWidth of [360, 390]) {
      await page.setViewportSize({ width: viewportWidth, height: 844 });

      const targets = await page.locator('header a:visible').evaluateAll((links) =>
        links.map((link) => {
          const { top, width, height, left, right } = link.getBoundingClientRect();

          return { top, width, height, left, right };
        }),
      );

      expect(targets).toHaveLength(5);
      expect(targets[1].left - targets[0].right).toBeGreaterThanOrEqual(10);

      for (const [index, target] of targets.entries()) {
        expect(target.width).toBeGreaterThanOrEqual(44);
        expect(target.height).toBeGreaterThanOrEqual(44);
        expect(target.top).toBe(targets[0].top);
        expect(target.left).toBeGreaterThanOrEqual(targets[index - 1]?.right ?? 0);
        expect(target.right).toBeLessThanOrEqual(viewportWidth);
      }
    }
  });
}

test('starts with antialiasing at DPR 2 and downshifts after sustained slow frames', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await page.goto('/es/');

  const harbor = page.locator('[data-scene=harbor]');
  const canvas = harbor.locator('canvas');

  await expect(harbor).toHaveAttribute('data-ready', '');

  await expect(canvas).toHaveJSProperty('width', 780);

  const antialias = await canvas.evaluate((element: HTMLCanvasElement) => {
    const context = element.getContext('webgl2') ?? element.getContext('webgl');

    return context?.getContextAttributes()?.antialias;
  });

  expect(antialias).toBe(true);

  await page.evaluate(() => {
    window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 40);
    window.cancelAnimationFrame = window.clearTimeout;
  });

  await page.emulateMedia({ reducedMotion: 'no-preference' });

  await expect(harbor).toHaveAttribute('data-running', 'true');

  await expect(canvas).toHaveJSProperty('width', 585, { timeout: 10_000 });

  await page.setViewportSize({ width: 400, height: 844 });

  await expect(canvas).toHaveJSProperty('width', 600);
});

async function swipe(cdp: CDPSession, points: { x: number; y: number }[]) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [points[0]] });

  for (const point of points.slice(1)) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
  }

  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('touch steers and fires, while vertical swipes over the canvas scroll without firing', async ({
  page,
  context,
}) => {
  await page.goto('/es/');

  const harbor = page.locator('[data-scene=harbor]');

  await expect(harbor).toHaveAttribute('data-running', 'true');

  const canvas = harbor.locator('canvas');

  await expect(canvas).toHaveCSS('touch-action', 'pan-y');

  const cdp = await context.newCDPSession(page);

  await swipe(cdp, [
    { x: 80, y: 687 },
    { x: 140, y: 687 },
    { x: 210, y: 687 },
    { x: 260, y: 687 },
  ]);

  await expect(harbor).toHaveAttribute('data-ship-x', '260');

  await expect(harbor).toHaveAttribute('data-shots', '0');

  await page.touchscreen.tap(205, 675);

  await expect(harbor).toHaveAttribute('data-shots', '1');

  await swipe(cdp, [
    { x: 205, y: 724 },
    { x: 206, y: 682 },
    { x: 206, y: 612 },
    { x: 206, y: 515 },
  ]);

  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);

  await expect(harbor).toHaveAttribute('data-shots', '1');

  await expect(page.locator('#score')).toHaveText(/^score\.value = \d+$/);
});

test('idle play hits a lantern and updates the score signal', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });

  await page.goto('/es/');

  await expect(page.locator('#score')).toHaveText(/^score\.value = [1-9]\d*$/, { timeout: 15_000 });
});

test('harbor stars twinkle and return to a steady sky with reduced motion', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1, // Keep the canvas resolution fixed during slow frames.
    reducedMotion: 'reduce',
  });

  try {
    const page = await context.newPage();
    const harbor = page.locator('[data-scene=harbor]');
    const cdp = await context.newCDPSession(page);

    // Sample enough stars to see twinkle even when a few stars reach their flat phase together.
    const sky = async () => {
      const { data } = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        clip: { x: 0, y: 80, width: 390, height: 240, scale: 1 },
        captureBeyondViewport: false,
        optimizeForSpeed: true,
      });

      return Buffer.from(data, 'base64');
    };
    const skyMatches = async (reference: Buffer) => {
      const frame = await sky();

      return frame.equals(reference);
    };

    await page.goto('/es/');

    await page.evaluate(async () => {
      for (const element of document.querySelectorAll<HTMLElement>('header, .hero .wrap')) {
        element.style.visibility = 'hidden';
      }

      await document.fonts.ready;
    });

    await expect(harbor).toHaveAttribute('data-running', 'false');

    await expect(harbor.locator('.scene-mount')).toHaveCSS('opacity', '1');

    const restingSky = await sky();

    await page.emulateMedia({ reducedMotion: 'no-preference' });

    await expect(harbor).toHaveAttribute('data-running', 'true');

    let liveSky = restingSky;

    await expect
      .poll(async () => {
        const frame = await sky();

        liveSky = frame;

        return frame.equals(restingSky);
      })
      .toBe(false);

    await expect.poll(() => skyMatches(liveSky)).toBe(false);

    await page.emulateMedia({ reducedMotion: 'reduce' });

    await expect(harbor).toHaveAttribute('data-running', 'false');

    await expect.poll(() => skyMatches(restingSky)).toBe(true);

    // Observe across enough time to see a live alpha change in this patch of sky.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 1000)));

    const still = await skyMatches(restingSky);

    expect(still).toBe(true);
  } finally {
    await context.close();
  }
});

test('reduced motion freezes the signal scene and controls redraw on demand', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await page.goto('/en/');

  const harbor = page.locator('[data-scene=harbor]');

  await expect(harbor).toHaveAttribute('data-running', 'false');

  const stage = page.locator('[data-scene=signals]');

  await stage.scrollIntoViewIfNeeded();

  await expect(stage).toHaveAttribute('data-running', 'false');

  const before = await stage.screenshot();

  const still = await stage.screenshot();

  expect(still).toEqual(before);

  await page.locator('#range-x').press('ArrowRight');

  await page.locator('#range-scale').press('ArrowRight');

  await page.locator('#range-rotation').press('ArrowRight');

  await page.getByRole('button', { name: 'Pink' }).click();

  await expect(page.locator('#value-x')).toHaveText('161');

  await expect(page.locator('#value-scale')).toHaveText('1.5');

  await expect(page.locator('#value-rotation')).toHaveText('0.01');

  await expect(page.locator('#value-glow')).toHaveText('Pink');

  await expect(page.getByRole('button', { name: 'Pink' })).toHaveAttribute('aria-pressed', 'true');

  await stage.scrollIntoViewIfNeeded();

  const changed = await stage.screenshot();

  expect(changed).not.toEqual(before);

  await page.emulateMedia({ reducedMotion: 'no-preference' });

  await expect(stage).toHaveAttribute('data-running', 'true');
});

test('copies the localized agent prompt', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);

  await page.goto('/es/');

  await page.getByRole('button', { name: 'Copiar' }).first().click();

  await expect(page.getByRole('status').filter({ hasText: 'Copiado' })).toBeVisible();

  const prompt = await page.locator('#prompt').textContent();

  const clipboard = await page.evaluate(() => navigator.clipboard.readText());

  expect(clipboard).toBe(prompt);
});

test('keeps the artwork and static signal values when WebGL is disabled', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;

    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
      return type.startsWith('webgl') ? null : Reflect.apply(original, this, [type, options]);
    } as typeof original;
  });

  await page.goto('/es/');

  const hero = page.locator('.hero');

  await expect(hero.locator('img')).toHaveJSProperty('complete', true);

  await expect(hero.locator('img')).not.toHaveJSProperty('naturalWidth', 0);

  await expect(hero.locator('.hud')).toBeHidden();

  await expect(hero.locator('canvas')).toHaveCount(0);

  await expect(page.locator('.static-signal-values')).toBeVisible();
});

test('serves the copy, artwork, links and FAQ without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });

  try {
    const page = await context.newPage();

    await page.goto('/en/');

    await expect(page.getByRole('heading', { name: locales.en.heading })).toBeVisible();

    await expect(page.locator('.hero img')).not.toHaveJSProperty('naturalWidth', 0);

    await expect(page.locator('.cp').first()).toBeHidden();

    await expect(page.locator('.hud')).toBeHidden();

    await page.getByText('Does it include physics?', { exact: true }).click();

    await expect(page.getByText(/No\. Pixora organizes the game/)).toBeVisible();

    await page.getByRole('link', { name: 'Español' }).click();

    await expect(page).toHaveURL('/es/');
  } finally {
    await context.close();
  }
});

test('redirects to English and serves localized 404 pages through the gateway', async ({ request, page }) => {
  const root = await request.get('/', { headers: { 'Accept-Language': 'es' }, maxRedirects: 0 });

  expect(root.status()).toBe(302);
  expect(root.headers()['location']).toBe('/en/');
  const missing = await page.goto('/es/missing/nested/');

  expect(missing?.status()).toBe(404);

  await expect(page.getByRole('heading', { name: 'Página no encontrada' })).toBeVisible();

  await page.getByRole('link', { name: 'English' }).click();

  await expect(page).toHaveURL('/en/missing/nested/');

  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('serves the docs and game through the gateway', async ({ page }) => {
  await page.goto('/docs/');

  await expect(page.getByRole('heading', { name: 'Pixora documentation' })).toBeVisible();

  await page.goto('/play/');

  await expect(page).toHaveTitle('Lantern Harbor');
});
