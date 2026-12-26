// src/app/patrol/hud/fuel-gauge.ts
import { computed, defineObject, input, Label, onInit } from 'pixora';

import { canPatrol } from '../fuel';

export const FuelGauge = defineObject((host) => {
  const fuel = input.required<number>();

  onInit(() => {
    const text = computed(() => (canPatrol(fuel.value) ? 'Ready to patrol' : 'Refueling'));

    host.add(Label, { inputs: { text } });
  });

  return { fuel };
});
