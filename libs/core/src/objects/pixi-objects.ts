import {
  type ColorSource,
  Container,
  Graphics,
  type PointData,
  Sprite,
  Text,
  Texture,
  type TextStyle,
  type TextStyleOptions,
} from 'pixi.js';

import { bindTextResolution } from '../app/text-resolution';
import { effect } from '../reactive/effect';

import { getConstruction } from './construction';
import { declareDisplayBinding } from './display-bindings';
import { GameObject } from './game-object';
import { input } from './input';

export abstract class PixiObject<Display extends Container> extends GameObject<Display> {
  /** Horizontal position in the parent's coordinate space. */
  readonly x = input(0);
  /** Vertical position in the parent's coordinate space. */
  readonly y = input(0);
  /** Rotation in radians. */
  readonly rotation = input(0);
  /** Uniform or per-axis scale. */
  readonly scale = input<number | PointData>(1);
  /** Local opacity. */
  readonly alpha = input(1);
  /** Whether PixiJS renders this object and its descendants. */
  readonly visible = input(true);
  /** Color multiplied into the rendered object. */
  readonly tint = input<ColorSource>(0xffffff);

  protected constructor(display: Display) {
    super(display);

    // These bindings read the final fields after setup. Capture the declarations so
    // an override in a derived base does not silently inherit replacement permission.
    getConstruction().replaceableInputs = {
      x: this.x,
      y: this.y,
      rotation: this.rotation,
      scale: this.scale,
      alpha: this.alpha,
      visible: this.visible,
      tint: this.tint,
    };
  }
}

/** A game object backed by a PixiJS Container. */
export class ContainerObject extends PixiObject<Container> {
  constructor() {
    super(new Container());
  }
}

/** A game object backed by a PixiJS Sprite. */
export class SpriteObject extends PixiObject<Sprite> {
  /** The texture to render. Its lifetime is managed by the caller. */
  readonly texture = input<Texture>(Texture.EMPTY);
  /** Uniform or per-axis normalized anchor. */
  readonly anchor = input<number | PointData>(0);

  constructor() {
    super(new Sprite());

    const display: { anchor: number | PointData; texture: Texture } = this.display;

    declareDisplayBinding(this.texture, display, 'texture');
    declareDisplayBinding(this.anchor, display, 'anchor');
  }
}

/** A game object backed by PixiJS Text. */
export class TextObject extends PixiObject<Text> {
  /** The string to render. */
  readonly text = input('');
  /** The PixiJS style or style options used to render the text. */
  readonly style = input<TextStyle | TextStyleOptions>({});

  constructor() {
    super(new Text());
    bindTextResolution(this.display);

    const display: { text: string; style: TextStyle | TextStyleOptions } = this.display;

    declareDisplayBinding(this.text, display, 'text');
    declareDisplayBinding(this.style, display, 'style');
  }
}

const emptyDraw = () => undefined;

/** A game object backed by PixiJS Graphics. */
export class GraphicsObject extends PixiObject<Graphics> {
  /** Redraws the owned graphics after initialization and when the callback's dependencies change. */
  readonly draw = input<(graphics: Graphics) => void>(emptyDraw);

  constructor() {
    super(new Graphics());
  }

  private readonly drawEffect = effect(() => {
    this.display.clear();
    this.draw.value(this.display);
  });
}
