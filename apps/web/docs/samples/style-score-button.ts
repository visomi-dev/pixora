import { Button, computed, Scene, signal } from 'pixora';

export class ScoreScreen extends Scene {
  private readonly score = signal(0);

  override onInit(): void {
    this.add(Button, {
      inputs: {
        label: computed(() => `Add point (${this.score.value})`),
        onTap: () => this.score.value++,
      },
    });
  }
}
