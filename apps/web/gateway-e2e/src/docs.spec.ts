import { expect, test } from '@playwright/test';

test('renders the docs at 360px in both themes under the gateway CSP', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });

  const errors: string[] = [];

  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });

  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      document.documentElement.dataset['cspViolation'] = event.violatedDirective;
    });
  });

  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });

    for (const route of [
      '',
      'guides/first-game/',
      'guides/objects/',
      'api/',
      'api/classes/GameObject/',
      'contributing/',
      'beacon/',
      'shared-world/',
      'game/',
    ]) {
      const response = await page.goto(`/docs/${route}`);

      expect(response!.headers()['content-security-policy']).toContain("style-src 'self'");

      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();

      await expect(page.locator('html')).toHaveCSS('color-scheme', theme);

      await expect(page.locator('html')).not.toHaveAttribute('data-csp-violation');

      await expect(page.locator('style, [style], script:not([src])')).toHaveCount(0);

      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

      expect(scrollWidth).toBe(360);
    }
  }

  expect(errors).toEqual([]);
});
