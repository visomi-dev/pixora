export type StarTwinkle = {
  phase: number;
  frequency: number;
  minAlpha: number;
  maxAlpha: number;
};

export function createStarTwinkle(random: () => number): StarTwinkle {
  return {
    phase: random(),
    frequency: 0.1 + random() * 0.1,
    minAlpha: random() * 0.2,
    maxAlpha: 0.4 + random() * 0.6,
  };
}

export function starAlpha(time: number, { phase, frequency, minAlpha, maxAlpha }: StarTwinkle): number {
  const cycles = time * frequency + phase;
  const t = cycles - Math.floor(cycles);
  // Fold the two ramps into one smoothstep with a flat rest at either end.
  const fade = Math.max(0, Math.min(1, Math.min(t - 0.25, 1 - t) * 4));
  const wave = fade * fade * (3 - 2 * fade);

  return minAlpha + wave * (maxAlpha - minAlpha);
}

export function createStarMotion(
  stars: readonly { art: { alpha: number }; restingAlpha: number; twinkle: StarTwinkle }[],
  redraw: () => void,
) {
  let motion: number | undefined;

  return (time: number, dt: number, ms: number, reduced: boolean) => {
    if (!dt && motion === 0) {
      return;
    }

    // Start from the poster brightness and ease back to it when motion is reduced.
    motion = Math.max(0, Math.min(1, (motion ?? 0) + (reduced ? -ms / 1000 : dt) / 0.5));
    const blend = motion * motion * (3 - 2 * motion);

    for (const { art, restingAlpha, twinkle } of stars) {
      art.alpha = restingAlpha + (starAlpha(time, twinkle) - restingAlpha) * blend;
    }

    if (reduced && motion > 0) {
      redraw();
    }
  };
}
