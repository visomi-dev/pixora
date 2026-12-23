import { describe, expect, it } from 'vitest';

import { seededRandom } from '../src/scenes/harbor-art';
import { createStarMotion, createStarTwinkle, starAlpha } from '../src/scenes/star-twinkle';

describe('star twinkle', () => {
  const random = seededRandom(59);
  const stars = Array.from({ length: 160 }, () => createStarTwinkle(random));

  it('stays within each star’s brightness range and repeats after five to ten seconds', () => {
    for (const star of stars) {
      const period = 1 / star.frequency;

      expect(period).toBeGreaterThanOrEqual(5);
      expect(period).toBeLessThanOrEqual(10);
      expect(star.minAlpha).toBeGreaterThanOrEqual(0);
      expect(star.minAlpha).toBeLessThanOrEqual(0.2);
      expect(star.maxAlpha).toBeGreaterThanOrEqual(0.4);
      expect(star.maxAlpha).toBeLessThanOrEqual(1);

      for (let step = 0; step <= 16; step++) {
        const time = (period * step) / 16;
        const alpha = starAlpha(time, star);

        expect(alpha).toBeGreaterThanOrEqual(star.minAlpha);
        expect(alpha).toBeLessThanOrEqual(star.maxAlpha + Number.EPSILON);
        expect(starAlpha(time + period, star)).toBeCloseTo(alpha, 12);
      }
    }
  });

  it('rests at both ends of the brightness range with gradual fades and a continuous wrap', () => {
    const star = stars[0];
    const at = (cycle: number) => starAlpha((1 + cycle - star.phase) / star.frequency, star);
    const midpoint = (star.minAlpha + star.maxAlpha) / 2;

    expect(at(0.05)).toBe(star.minAlpha);
    expect(at(0.2)).toBe(star.minAlpha);
    expect(at(0.375)).toBeCloseTo(midpoint);
    expect(at(0.55)).toBeCloseTo(star.maxAlpha);
    expect(at(0.7)).toBeCloseTo(star.maxAlpha);
    expect(at(0.875)).toBeCloseTo(midpoint);
    expect(at(1 - 0.000001)).toBeCloseTo(at(1 + 0.000001), 9);
  });

  it('lets stars brighten and dim at the same time', () => {
    const changes = stars.map((star) => starAlpha(1, star) - starAlpha(0, star));

    expect(Math.max(...changes)).toBeGreaterThan(0.1);
    expect(Math.min(...changes)).toBeLessThan(-0.1);
  });

  it('returns every star to its resting alpha in one reduced-motion update', () => {
    const displayStars = stars.map((twinkle) => ({
      art: { alpha: 1 },
      restingAlpha: (twinkle.minAlpha + twinkle.maxAlpha) / 2,
      twinkle,
    }));
    const update = createStarMotion(displayStars);
    const restingAlphas = displayStars.map(({ restingAlpha }) => restingAlpha);
    const alphas = () => displayStars.map(({ art }) => art.alpha);

    update(0, 0, false);
    expect(alphas()).toEqual(restingAlphas);

    update(0.05, 0.05, false);
    expect(alphas()).not.toEqual(restingAlphas);

    update(0.05, 0, true);
    expect(alphas()).toEqual(restingAlphas);
  });
});
