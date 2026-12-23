import { expect, test } from '@playwright/test';

test('serves the site, docs and playable game without browser errors', async ({ page }) => {
  const errors: string[] = [];

  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    const text = message.text();

    if (message.type() === 'error' || /content security policy/i.test(text)) {
      errors.push(text);
    }
  });

  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      document.documentElement.dataset['cspViolation'] = event.violatedDirective;
    });

    // PixiJS measures HUD text before drawing it into a texture.
    const measureText = CanvasRenderingContext2D.prototype.measureText;

    CanvasRenderingContext2D.prototype.measureText = function (text) {
      if (/^WAVE +1 \/ 3$/.test(text)) {
        document.documentElement.dataset['wave'] = text.replaceAll(/ +/g, ' ');
      }

      return measureText.call(this, text);
    };
  });

  await page.emulateMedia({ colorScheme: 'light' });

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Draw with PixiJS. Build the game with Pixora.' })).toBeVisible();

  await expect(page.locator('html')).not.toHaveAttribute('data-csp-violation', /.+/);

  await page.goto('/docs/');

  await expect(page.getByRole('heading', { name: 'Pixora documentation' })).toBeVisible();

  const switcher = page.getByRole('button', { name: 'Dark theme' });

  await expect(switcher).toHaveAttribute('aria-pressed', 'false');

  await switcher.click();

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Draw with PixiJS. Build the game with Pixora.' })).toBeVisible();

  await expect(switcher).toHaveCount(0);

  await page.goto('/docs/');

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');

  await expect(page.locator('html')).not.toHaveAttribute('data-theme-transition');

  await expect(page.locator('html')).not.toHaveAttribute('data-csp-violation', /.+/);

  await page.goto('/play/');

  await expect(page).toHaveTitle('Lantern Harbor');

  await expect(page.getByRole('status')).toBeHidden();

  const game = page.getByLabel('Lantern Harbor', { exact: true });

  await expect(game).toBeFocused();

  await game.press('Enter');

  await expect(page.locator('html')).toHaveAttribute('data-wave', 'WAVE 1 / 3');

  await expect(page.locator('html')).not.toHaveAttribute('data-csp-violation', /.+/);

  expect(errors).toEqual([]);
});

test('serves the agent index, health probe, and custom 404', async ({ request }) => {
  const index = await request.get('/docs/llms.txt');

  await expect(index).toBeOK();

  expect(index.headers()['content-type']).toMatch(/^text\/plain\b/);

  const text = await index.text();

  expect(text).toContain('# Pixora');

  const health = await request.get('/healthz');

  await expect(health).toBeOK();

  const status = await health.json();

  expect(status).toEqual({ status: 'ok' });

  const missing = await request.get('/missing');
  const html = await missing.text();

  expect(missing.status()).toBe(404);
  expect(html).toContain('Back to Pixora');
});

test('serves the motion check and enables same-origin sensors under the gateway policy', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      document.documentElement.dataset['cspViolation'] = event.violatedDirective;
    });
  });

  const response = await page.goto('/play/motion-check.html');

  expect(response?.ok()).toBe(true);
  expect(response?.headers()['permissions-policy']).toBe('accelerometer=(self), gyroscope=(self)');
  expect(response?.headers()['content-security-policy']).toContain("script-src 'self';style-src 'self'");

  await expect(page.getByRole('heading', { name: 'iPhone motion check' })).toBeVisible();

  await expect(page.locator('#tilt canvas')).toBeVisible();

  const start = page.getByRole('button', { name: 'Start' });

  await expect(start).toHaveCSS('min-height', '44px');

  await start.click();

  await expect(page.getByRole('status')).toContainText('Active');

  await page.evaluate(() => {
    window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x: 1, y: 2, z: 3 } }));
  });

  await expect(page.locator('#acceleration')).toHaveText('x 1.00 y 2.00 z 3.00');

  await expect(page.locator('html')).not.toHaveAttribute('data-csp-violation', /.+/);
});
