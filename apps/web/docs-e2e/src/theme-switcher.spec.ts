import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 360, height: 800 }, colorScheme: 'light' });

test('moves both icons and interpolates the page and syntax colors together', async ({ page }) => {
  // The guide's live example would load while this test measures frame timing.
  await page.route('**/examples/**', (route) => route.abort());

  await page.goto('./guides/signals/');

  const switcher = page.getByRole('button', { name: 'Dark theme' });
  const active = page.locator('[data-theme-transition]');

  await expect(switcher).toBeEnabled();

  await expect(active).toHaveCount(0);

  await expect(page.locator('.astro-code [data-shiki]').first()).toBeVisible();

  const idleDuration = await switcher.evaluate((button) => getComputedStyle(button).transitionDuration);
  const initialBackground = await page.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor);

  for (const [dark, incoming, outgoing] of [
    [true, 1, 0],
    [false, 0, 1],
  ] as const) {
    const motion = await switcher.evaluate(async (button) => {
      const probes = [
        [document.body, 'background-color'],
        [document.querySelector('h1')!, 'color'],
        [document.querySelector('.doc-body h2')!, 'color'],
        [document.querySelector('.doc-body > p')!, 'color'],
        [document.querySelector('header')!, 'border-bottom-color'],
        [document.querySelector('.astro-code')!, 'background-color'],
        [document.querySelector('.astro-code [data-shiki]')!, 'color'],
      ] as const;
      const icons = [...button.querySelectorAll('svg')];
      const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      // Compare rendered colors even when Chromium serializes the transition in a different color space.
      const colors = () =>
        probes.map(([element, property]) => {
          pixel.fillStyle = getComputedStyle(element).getPropertyValue(property);
          pixel.fillRect(0, 0, 1, 1);

          return pixel.getImageData(0, 0, 1, 1).data.join(',');
        });
      const before = colors();

      (button as HTMLButtonElement).click();

      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

      const iconAnimations = icons.flatMap((icon) => icon.getAnimations()).filter((a) => a instanceof CSSAnimation);
      const subjects = new Set(probes.map(([element]) => element));
      const colorTransitions = document.getAnimations().filter((animation) => {
        const effect = animation.effect as KeyframeEffect | null;

        return animation instanceof CSSTransition && effect?.target && subjects.has(effect.target);
      });
      const animations = [...iconAnimations, ...colorTransitions];

      await Promise.all(animations.map((animation) => animation.ready));

      const timing = animations.map((animation) => ({
        duration: animation.effect!.getTiming().duration,
        easing:
          animation instanceof CSSAnimation
            ? (animation.effect as KeyframeEffect).getKeyframes()[0].easing
            : animation.effect!.getTiming().easing,
        startTime: animation.startTime,
      }));

      for (const animation of animations) {
        animation.pause();
      }

      const samples = [0, 200, 399].map((time) => {
        for (const animation of animations) {
          animation.currentTime = time;
        }

        return {
          colors: colors(),
          icons: icons.map((icon) => {
            const style = getComputedStyle(icon);

            return { y: Number.parseFloat(style.translate.split(' ')[1] ?? '0'), opacity: Number(style.opacity) };
          }),
        };
      });

      for (const animation of animations) {
        animation.finish();
      }

      return { before, samples, timing, iconCount: iconAnimations.length };
    });

    expect(motion.iconCount).toBe(2);
    expect(motion.timing.length).toBeGreaterThan(2);
    for (const timing of motion.timing) {
      expect(timing.duration).toBe(400);
      expect(timing.easing).toBe('ease-in-out');
    }

    // WebKit can omit start times for individual transitions on the same element.
    const startTimes = motion.timing.flatMap(({ startTime }) => (typeof startTime === 'number' ? [startTime] : []));

    expect(startTimes.length).toBeGreaterThan(1);

    expect(Math.max(...startTimes) - Math.min(...startTimes)).toBeLessThan(34);

    const [start, middle, end] = motion.samples;

    expect(start.colors).toEqual(motion.before);
    expect(middle.colors[1]).toBe(middle.colors[2]);
    for (const [index, color] of middle.colors.entries()) {
      expect(color).not.toBe(start.colors[index]);
      expect(color).not.toBe(end.colors[index]);
    }

    expect(start.icons[incoming].y).toBeGreaterThan(40);
    expect(middle.icons[incoming].y).toBeGreaterThan(0);
    expect(end.icons[incoming].y).toBeCloseTo(0, 1);
    expect(start.icons[outgoing].y).toBe(0);
    expect(middle.icons[outgoing].y).toBeLessThan(0);
    expect(end.icons[outgoing].y).toBeLessThan(-40);
    expect(middle.icons[incoming].opacity).toBeGreaterThan(start.icons[incoming].opacity);
    expect(middle.icons[outgoing].opacity).toBeLessThan(start.icons[outgoing].opacity);

    await expect(switcher).toHaveAttribute('aria-pressed', String(dark));

    await expect(active).toHaveCount(0);

    await expect(switcher).toHaveCSS('transition-duration', idleDuration);
  }

  await switcher.evaluate(async (button: HTMLButtonElement) => {
    button.click();

    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

    button.click();
  });

  await expect(switcher).toHaveAttribute('aria-pressed', 'false');

  await expect(active).toHaveCount(0);

  await expect(page.locator('body')).toHaveCSS('background-color', initialBackground);
});

test('swaps the home theme icons while the result animation keeps running', async ({ page }) => {
  await page.goto('./');

  const switcher = page.getByRole('button', { name: 'Dark theme' });
  const sun = switcher.locator('.ui-theme-sun');
  const moon = switcher.locator('.ui-theme-moon');
  const marker = page.locator('.stage b');
  const root = page.locator('html');

  await expect(sun).toHaveCSS('opacity', '1');

  await expect(moon).toHaveCSS('opacity', '0');

  await expect(marker).toHaveCSS('animation-play-state', 'running');

  await switcher.click();

  await expect(root).not.toHaveAttribute('data-theme-transition');

  await expect(moon).toHaveCSS('opacity', '1');

  await expect(sun).toHaveCSS('opacity', '0');

  await expect(marker).toHaveCSS('animation-play-state', 'running');

  await expect(marker).not.toHaveCSS('animation-name', 'none');
});

test('restores the choice without animation on reload and across docs pages', async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('animationstart', (event) => {
      if (event.animationName.startsWith('ui-theme-')) {
        document.documentElement.dataset['iconAnimated'] = '';
      }
    });
  });

  await page.goto('./');

  const switcher = page.getByRole('button', { name: 'Dark theme' });
  const root = page.locator('html');

  await expect(switcher).toHaveAttribute('aria-pressed', 'false');

  await expect(switcher).toBeEnabled();

  await expect(root).not.toHaveAttribute('data-icon-animated');

  await expect(root).toHaveCSS('color-scheme', 'light');

  await switcher.click();

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');

  await page.reload();

  await expect(switcher).toBeEnabled();

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');

  await expect(root).toHaveCSS('color-scheme', 'dark');

  await expect(root).not.toHaveAttribute('data-icon-animated');

  await expect(root).not.toHaveAttribute('data-theme-transition');

  for (const path of ['api/', 'shared-world/', 'beacon/', 'game/']) {
    await page.goto(`./${path}`);

    await expect(switcher).toHaveAttribute('aria-pressed', 'true');

    await expect(root).toHaveCSS('color-scheme', 'dark');

    await expect(root).not.toHaveAttribute('data-icon-animated');
  }
});

test('follows the system until a choice is made and honors reduced motion', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });

  await page.goto('./');

  const switcher = page.getByRole('button', { name: 'Dark theme' });

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');

  await page.emulateMedia({ colorScheme: 'light' });

  await expect(switcher).toHaveAttribute('aria-pressed', 'false');

  await page.emulateMedia({ colorScheme: 'dark' });

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');

  await switcher.click();

  await expect(switcher).toHaveAttribute('aria-pressed', 'false');

  const lightAnimations = await page.evaluate(() => document.getAnimations().length);

  expect(lightAnimations).toBe(0);

  await page.emulateMedia({ colorScheme: 'light' });

  await page.emulateMedia({ colorScheme: 'dark' });

  await expect(switcher).toHaveAttribute('aria-pressed', 'false');

  await switcher.click();

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');

  const darkAnimations = await page.evaluate(() => document.getAnimations().length);

  expect(darkAnimations).toBe(0);
});

test('switches with storage blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage blocked', 'SecurityError');
      },
    });
  });

  await page.goto('./');

  const switcher = page.getByRole('button', { name: 'Dark theme' });

  await expect(switcher).toHaveAttribute('aria-pressed', 'false');

  await switcher.click();

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');

  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
});

test('syncs the choice to another docs tab', async ({ context, page }) => {
  const other = await context.newPage();

  await page.goto('./');

  await other.goto('./api/');

  const switcher = other.getByRole('button', { name: 'Dark theme' });

  await expect(switcher).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: 'Dark theme' }).click();

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');
});

test('fits the header at phone, tablet and desktop widths and shows keyboard focus', async ({ page }) => {
  await page.goto('./');

  const header = page.getByRole('banner');
  const logo = header.getByRole('link', { name: 'Pixora Docs' });
  const switcher = header.getByRole('button', { name: 'Dark theme' });
  const search = header.getByRole('button', { name: 'Search the docs' });
  const menu = header.getByRole('button', { name: 'Open the docs menu' });

  await page.keyboard.press('Tab');

  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();

  // Focus the preceding control so Tab enters the theme switcher on each engine.
  await search.focus();

  await page.keyboard.press('Tab');

  await expect(switcher).toBeFocused();

  await expect(switcher).toHaveCSS('outline-width', '2px');

  await expect(switcher).not.toHaveCSS('outline-color', 'rgba(0, 0, 0, 0)');

  await page.keyboard.press('Space');

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');

  for (const width of [320, 360, 390, 768]) {
    await page.setViewportSize({ width, height: 800 });

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

    expect(scrollWidth).toBe(width);

    for (const control of [menu, logo, search, switcher]) {
      const box = await control.boundingBox();

      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    }
  }

  for (const width of [960, 1200, 1440]) {
    await page.setViewportSize({ width, height: 800 });

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

    expect(scrollWidth).toBe(width);

    await expect(menu).toBeHidden();

    await expect(header.getByRole('link', { name: 'Pixora on GitHub' })).toBeVisible();

    await expect(header.getByRole('navigation', { name: 'Sections' }).getByRole('link')).toHaveCount(2);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, colorScheme: 'dark' });

  test('uses the system theme and hides the disabled switcher', async ({ page }) => {
    await page.goto('./');

    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');

    await expect(page.locator('button[data-theme-switcher]')).toBeDisabled();

    await expect(page.getByRole('button', { name: 'Dark theme' })).toBeHidden();

    await expect(page.getByRole('heading', { name: 'Pixora documentation' })).toBeVisible();

    await page.getByRole('link', { name: /^Installation.*Install/ }).click();

    await page.getByText('On this page', { exact: true }).filter({ visible: true }).click();

    await expect(
      page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Requirements' }),
    ).toBeVisible();
  });
});
