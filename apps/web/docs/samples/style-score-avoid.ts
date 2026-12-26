import { signal } from 'pixora';

export const score = signal(0);
export const scoreLabel = signal(`Score: ${score.value}`);
