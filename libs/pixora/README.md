# Pixora

Pixora is a TypeScript library for building web games with PixiJS v8. Its API is being rebuilt around signals and game objects.

## Reactive core

Read and update signals through `.value`. Computed signals derive read-only values, and `batch` groups updates so effects observe them together.

```ts
import { computed, effect, Scope, signal } from 'pixora';

const scope = new Scope();
const score = signal(0);
const label = computed(() => `Score ${score.value}`);

scope.run(() => {
  effect(() => console.log(label.value));
});

score.value += 10;
scope.dispose();
```

Effects start immediately in `scope.run()` and are disposed with their scope. An effect may return a cleanup for its current run. Use `scope.createChild()` for a nested lifetime and `scope.onDestroy()` for other resources.

See the [Pixora repository](https://github.com/visomi-dev/pixora) for development instructions and project history.
