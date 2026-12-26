import { Button, computed, defineScene, onInit, signal } from 'pixora';

export const ScoreScreen = defineScene((host) => {
  const score = signal(0);

  onInit(() => {
    host.add(Button, {
      inputs: {
        label: computed(() => `Add point (${score.value})`),
        onTap: () => score.value++,
      },
    });
  });
});
