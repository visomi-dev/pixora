import { batch, computed, effect, Scope, signal } from 'pixora';

const score = signal(0);
const lives = signal(3);
const label = computed(() => `Score ${score.value} · Lives ${lives.value}`);
const scope = new Scope();

scope.run(() => {
  effect(() => console.log(label.value));
});

batch(() => {
  score.value += 10;
  lives.value -= 1;
});

scope.dispose();
