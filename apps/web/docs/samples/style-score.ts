import { computed, signal } from 'pixora';

export const score = signal(0);
export const scoreLabel = computed(() => `Score: ${score.value}`);
