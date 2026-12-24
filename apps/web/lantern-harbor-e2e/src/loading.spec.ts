import { expect, test } from '@playwright/test';

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`shows the Pixora mark while the harbor loads with reduced motion set to ${reducedMotion}`, async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });

    await page.emulateMedia({ reducedMotion });

    await page.route('**/*.js', async (route) => {
      await held;

      await route.continue();
    });

    await page.goto('./', { waitUntil: 'commit' });

    const status = page.getByRole('status');
    const mark = status.locator('.loader');

    await expect(status).toContainText('Loading harbor');

    await expect(status).toHaveCSS('opacity', '1');

    await expect(mark).toHaveCSS('opacity', '1');

    await expect(mark).toHaveCSS('mask-image', reducedMotion === 'reduce' ? /isotype/ : /pixora-loader-smil/);

    release();

    await expect(status).toBeHidden();

    await expect(page.getByLabel('Lantern Harbor', { exact: true })).toBeFocused();
  });
}
