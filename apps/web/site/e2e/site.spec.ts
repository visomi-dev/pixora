import { expect, test } from '@playwright/test';

test('shows the install commands and links to the docs and game', async ({ page }) => {
  await page.goto('/en/');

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

test('redirects to English regardless of the browser language', async ({ request, page }) => {
  const root = await request.get('/', { headers: { 'Accept-Language': 'es' }, maxRedirects: 0 });

  expect(root.status()).toBe(302);
  expect(root.headers()['location']).toBe('/en/');

  await page.goto('/');

  await expect(page).toHaveURL('/en/');
});

test('switches the page between English and Spanish with alternate links and no CSP violations', async ({ page }) => {
  const violations: string[] = [];

  page.on('console', (message) => {
    if (/content security policy/i.test(message.text())) {
      violations.push(message.text());
    }
  });

  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      document.documentElement.dataset['cspViolation'] = event.violatedDirective;
    });
  });

  await page.goto('/en/?from=example');

  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await expect(page.getByRole('heading', { name: 'Build web games with PixiJS' })).toBeVisible();

  await expect(page.locator('head link[hreflang="es"]')).toHaveAttribute('href', 'https://pixora.visomi.dev/es/');

  await expect(page.locator('head link[hreflang="x-default"]')).toHaveAttribute(
    'href',
    'https://pixora.visomi.dev/en/',
  );

  await expect(page.locator('html')).not.toHaveAttribute('data-csp-violation', /.+/);

  await page.getByRole('link', { name: 'Español' }).click();

  await expect(page).toHaveURL('/es/?from=example');

  await expect(page.locator('html')).toHaveAttribute('lang', 'es');

  await expect(page.getByRole('heading', { name: 'Crea juegos web con PixiJS' })).toBeVisible();

  await expect(page.getByText(/elige la etiqueta next\./)).toBeVisible();

  await expect(page.locator('head link[hreflang="en"]')).toHaveAttribute('href', 'https://pixora.visomi.dev/en/');

  await expect(page.getByRole('link', { name: 'Español' })).toHaveAttribute('aria-current', 'page');

  await expect(page.locator('html')).not.toHaveAttribute('data-csp-violation', /.+/);

  await page.getByRole('link', { name: 'English' }).click();

  await expect(page).toHaveURL('/en/?from=example');

  expect(violations).toEqual([]);
});

test('switches the language of a missing page without changing its path', async ({ page }) => {
  const missing = await page.goto('/es/missing/nested/');

  expect(missing?.status()).toBe(404);

  await expect(page.getByRole('heading', { name: 'Página no encontrada' })).toBeVisible();

  await page.getByRole('link', { name: 'English' }).click();

  await expect(page).toHaveURL('/en/missing/nested/');

  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('serves the docs and the game through the gateway', async ({ page }) => {
  await page.goto('/docs/');

  await expect(page.getByRole('heading', { name: 'Build games with Pixora' })).toBeVisible();

  await page.goto('/play/');

  await expect(page).toHaveTitle('Lantern Harbor');
});
