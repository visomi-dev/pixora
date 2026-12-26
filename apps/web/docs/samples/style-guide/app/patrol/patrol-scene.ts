// src/app/patrol/patrol-scene.ts
import { inject, InjectionToken, Scene, signal } from 'pixora';

import { fullTank } from './fuel';
import { FuelGauge } from './hud/fuel-gauge';

export const RefillDelay = new InjectionToken<number>('Refill delay in milliseconds');

export class PatrolScene extends Scene {
  private readonly refillDelay = inject(RefillDelay);
  private readonly fuel = signal(0);

  override onInit(): void {
    this.add(FuelGauge, { inputs: { fuel: this.fuel } });
  }

  override onEnter(): void {
    const timer = window.setTimeout(() => (this.fuel.value = fullTank), this.refillDelay);

    this.scope.onDestroy(() => window.clearTimeout(timer));
  }
}
