import { AssetRegistry, inject, Input, Scene, SpriteObject } from 'pixora';

import { Navigation } from '../navigation.js';
import { type assets, BestScore } from '../settings.js';

export abstract class HarborScene<Payload = undefined> extends Scene<Payload> {
  private readonly assets = inject<AssetRegistry<typeof assets>>(AssetRegistry);

  protected readonly nav = inject(Navigation);
  protected readonly best = inject(BestScore);
  protected readonly keyboard = inject(Input).keyboard;

  override async onPrepare(abort: AbortSignal): Promise<void> {
    await this.assets.loadBundle('harbor', abort);

    abort.throwIfAborted();

    this.add(SpriteObject, { inputs: { texture: this.assets.get('harbor'), scale: 0.5 } });

    this.compose();
  }

  protected abstract compose(): void;
}
