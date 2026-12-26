# Game objects and inputs

Use `defineObject(setup)` for a container-backed object or `defineObject(SpriteObject, setup)` for a sprite base. Call `inject` and register function hooks during synchronous setup, or use class fields and constructors. Capture dependencies there for use in hooks and after an `await`.

## Function form

Declare inputs with `input(defaultValue)` or `input.required<T>()`. Return each newly declared input under exactly one key. Choose names distinct from base members such as `x`, `scale`, and `display`. Read connected inputs and add children in `onInit`. The scene passes a signal for `score` and a plain callback for `awardPoint`. [Pass values and signals to children](https://pixora.visomi.dev/docs/guides/objects/#pass-values-and-signals-to-children)

```ts
import { Button, computed, defineObject, defineScene, input, onInit, signal } from 'pixora';

const ScoreControl = defineObject((host) => {
  const score = input.required<number>();
  const awardPoint = input.required<() => void>();

  onInit(() => {
    const label = computed(() => `Add point (${score.value})`);
    host.add(Button, { inputs: { label, onTap: awardPoint } });
  });

  return { score, awardPoint };
});

const Play = defineScene((host) => {
  const score = signal(0);
  const awardPoint = () => {
    score.value += 1;
  };

  onInit(() => {
    host.add(ScoreControl, { inputs: { x: 16, y: 16, score, awardPoint } });
  });
});
```

## Class form

Declare inputs as public `readonly` fields on a concrete base such as `ContainerObject`. The same `add` call accepts a class or function definition. A class scene receives entry data through `this.payload`. [Register screens and their payloads](https://pixora.visomi.dev/docs/guides/scenes-and-overlays/#register-screens-and-their-payloads)

```ts
import { Button, computed, ContainerObject, input, Scene, signal } from 'pixora';

class ScoreControl extends ContainerObject {
  readonly score = input.required<number>();
  readonly awardPoint = input.required<() => void>();

  override onInit(): void {
    const label = computed(() => `Add point (${this.score.value})`);
    this.add(Button, { inputs: { label, onTap: this.awardPoint } });
  }
}

type PlayPayload = { score: number };

class Play extends Scene<PlayPayload> {
  override onInit(): void {
    const score = signal(this.payload.score);
    const awardPoint = () => {
      score.value += 1;
    };

    this.add(ScoreControl, { inputs: { x: 16, y: 16, score, awardPoint } });
  }
}
```
