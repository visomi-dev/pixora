import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 360, height: 800 }, colorScheme: 'light' });

test('moves both icons and interpolates the page and syntax colors together', async ({ page }) => {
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
        [document.querySelector('.prose-docs h2')!, 'color'],
        [document.querySelector('.prose-docs > p')!, 'color'],
        [document.querySelector('header')!, 'border-bottom-color'],
        [document.querySelector('.astro-code')!, 'background-color'],
        [document.querySelector('.astro-code [data-shiki]')!, 'color'],
      ] as const;
      const icons = [...button.querySelectorAll('svg')];
      const pixel = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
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
      const colorTransitions = document.getAnimations().filter((a) => a instanceof CSSTransition);
      const animations = [...iconAnimations, ...colorTransitions];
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
      expect(timing).toEqual({ duration: 400, easing: 'ease-in-out', startTime: motion.timing[0].startTime });
    }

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

test('raises the moon as the sun sets and keeps the harbor in sync with the switcher', async ({ page }) => {
  await page.goto('./');

  const switcher = page.getByRole('button', { name: 'Dark theme' });
  const sun = page.locator('.day.harbor-orbit');
  const moon = page.locator('.night.harbor-orbit');
  const stars = page.locator('.harbor-stars');

  await expect(switcher).toBeEnabled();

  await expect(sun).toHaveCSS('opacity', '1');

  await expect(stars).toHaveCSS('opacity', '0');

  const motion = await switcher.evaluate(async (button: HTMLButtonElement) => {
    const orbits = [...document.querySelectorAll('.harbor-orbit')];
    const positions = () => orbits.map((element) => new DOMMatrix(getComputedStyle(element).transform).m42);
    const before = positions();

    button.click();

    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

    const transitions = orbits.flatMap((orbit) =>
      orbit.getAnimations().filter((animation) => animation instanceof CSSTransition),
    );
    const timing = transitions.map((animation) => animation.effect!.getTiming());

    for (const animation of transitions) {
      animation.pause();
      animation.currentTime = 200;
    }

    const middle = positions();

    for (const animation of transitions) {
      animation.finish();
    }

    return { before, middle, durations: timing.map(({ duration }) => duration) };
  });

  expect(motion.before).toEqual([0, 150]);
  expect(motion.middle).toEqual([75, 75]);
  expect(motion.durations).toEqual([400, 400, 400, 400]);

  await expect(page.locator('[data-theme-transition]')).toHaveCount(0);

  await expect(moon).toHaveCSS('opacity', '1');

  await expect(sun).toHaveCSS('opacity', '0');

  await expect(stars).toHaveCSS('opacity', '1');

  const cycles = await stars
    .locator('circle')
    .evaluateAll((elements) => elements.map((star) => Number.parseFloat(getComputedStyle(star).animationDuration)));

  expect(cycles).toHaveLength(14);
  expect(new Set(cycles).size).toBe(cycles.length);
  expect(Math.min(...cycles)).toBeGreaterThanOrEqual(5);
  expect(Math.max(...cycles)).toBeLessThanOrEqual(10);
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
  const logo = header.getByRole('link', { name: 'Pixora', exact: true });
  const switcher = header.getByRole('button', { name: 'Dark theme' });
  const links = header.getByRole('navigation').getByRole('link');

  await page.keyboard.press('Tab');

  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();

  await page.keyboard.press('Tab');

  await expect(logo).toBeFocused();

  for (const name of ['Docs', 'Play', 'GitHub']) {
    await page.keyboard.press('Tab');

    await expect(header.getByRole('link', { name, exact: true })).toBeFocused();
  }

  await page.keyboard.press('Tab');

  await expect(switcher).toBeFocused();

  await expect(switcher).toHaveCSS('outline-width', '3px');

  await expect(switcher).not.toHaveCSS('outline-color', 'rgba(0, 0, 0, 0)');

  await page.keyboard.press('Space');

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const logoBox = await logo.boundingBox();
    const switcherBox = await switcher.boundingBox();
    const linkBoxes = await links.evaluateAll((elements) =>
      elements.map((link) => link.getBoundingClientRect().toJSON()),
    );

    expect(scrollWidth).toBe(width);
    expect(logoBox!.height).toBeGreaterThanOrEqual(44);
    expect(switcherBox!.width).toBe(44);
    expect(switcherBox!.height).toBe(44);
    expect(switcherBox!.x + switcherBox!.width).toBeLessThanOrEqual(width);
    expect(linkBoxes).toHaveLength(3);

    for (const link of linkBoxes) {
      expect(link.width).toBeGreaterThanOrEqual(44);
      expect(link.height).toBeGreaterThanOrEqual(44);
      expect(link.x).toBeGreaterThanOrEqual(logoBox!.x + logoBox!.width);
      expect(link.x + link.width).toBeLessThanOrEqual(switcherBox!.x);
    }
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, colorScheme: 'dark' });

  test('uses the system theme and hides the disabled switcher', async ({ page }) => {
    await page.goto('./');

    await expect(page.locator('html')).toHaveCSS('color-scheme', 'light dark');

    await expect(page.locator('button[data-theme-switcher]')).toBeDisabled();

    await expect(page.getByRole('button', { name: 'Dark theme' })).toBeHidden();

    await expect(page.getByRole('heading', { name: 'Build games with Pixora' })).toBeVisible();

    await expect(page.locator('.night.harbor-orbit')).toHaveCSS('opacity', '1');

    await page.getByRole('link', { name: 'Get started' }).click();

    await page.getByText('On this page', { exact: true }).filter({ visible: true }).click();

    await expect(
      page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Requirements' }),
    ).toBeVisible();
  });
});
