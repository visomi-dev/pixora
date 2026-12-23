import { effect, signal } from 'pixora';

import { HarborScene } from './harbor-scene';
import { mountScene } from './mount-scene';

export function mountHarbor(element: HTMLElement, lifetime: AbortSignal): Promise<void> {
  const copy = element.parentElement?.querySelector<HTMLElement>('.copy');
  const buttons = copy?.querySelector<HTMLElement>('.row');
  const scoreText = element.parentElement?.querySelector('#score');
  const score = signal(0);
  const copyBounds = signal({ bottom: 0, buttons: 0 });

  return mountScene(element, lifetime, HarborScene, (scope, reduced, redraw) => {
    function measure() {
      const top = element.getBoundingClientRect().top;
      const bottom = (copy?.getBoundingClientRect().bottom ?? top) - top;
      const buttonBottom = (buttons?.getBoundingClientRect().bottom ?? top) - top;

      if (bottom === copyBounds.value.bottom && buttonBottom === copyBounds.value.buttons) {
        return;
      }

      copyBounds.value = { bottom, buttons: buttonBottom };
      redraw();
    }
    measure();
    const observer = new ResizeObserver(measure);

    if (copy) {
      observer.observe(copy);
    }

    if (buttons) {
      observer.observe(buttons);
    }

    scope.onDestroy(() => observer.disconnect());
    scope.run(() =>
      effect(() => {
        if (scoreText) {
          scoreText.textContent = `score.value = ${score.value}`;
        }
      }),
    );
    element.dataset['shots'] = '0';

    return { element, copyBounds, reduced, redraw, score };
  });
}
