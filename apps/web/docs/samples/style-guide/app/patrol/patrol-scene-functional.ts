// src/app/patrol/patrol-scene.ts
import { defineScene, inject, InjectionToken, onEnter, onInit, signal } from 'pixora';

import { fullTank } from './fuel';
import { FuelGauge } from './hud/fuel-gauge';

export const RefillDelay = new InjectionToken<number>('Refill delay in milliseconds');

export const PatrolScene = defineScene((host) => {
  const refillDelay = inject(RefillDelay);
  const fuel = signal(0);

  onInit(() => {
    host.add(FuelGauge, { inputs: { fuel } });
  });

  onEnter(() => {
    const timer = window.setTimeout(() => (fuel.value = fullTank), refillDelay);

    host.scope.onDestroy(() => window.clearTimeout(timer));
  });
});
