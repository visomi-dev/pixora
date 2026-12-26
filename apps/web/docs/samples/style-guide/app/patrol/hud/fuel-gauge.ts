// src/app/patrol/hud/fuel-gauge.ts
import { computed, ContainerObject, input, Label } from 'pixora';

import { canPatrol } from '../fuel';

export class FuelGauge extends ContainerObject {
  readonly fuel = input.required<number>();

  override onInit(): void {
    const text = computed(() => (canPatrol(this.fuel.value) ? 'Ready to patrol' : 'Refueling'));

    this.add(Label, { inputs: { text } });
  }
}
