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

import { RenderRequest } from '../app/render-request';
import { bindTextResolution } from '../app/text-resolution';
import { inject } from '../di/injector';
import { effect } from '../reactive/effect';

import { getConstruction } from './construction';
import { declareDisplayBinding } from './display-bindings';
import { GameObject } from './game-object';
import { input } from './input';

/** Coordinates PixiJS display bindings. Input changes are queued for the display write phase of a frame. */
export abstract class PixiObject<Display extends Container> extends GameObject<Display> {
  /** Horizontal position in parent-local units. Defaults to zero. */
  readonly x = input(0);
  /** Vertical position in parent-local units. Defaults to zero. */
  readonly y = input(0);
  /** Rotation in radians. Defaults to zero. */
  readonly rotation = input(0);
  /** Uniform or per-axis scale. Defaults to one. */
  readonly scale = input<number | PointData>(1);
  /** Local opacity, with zero transparent and one opaque. Defaults to one. */
  readonly alpha = input(1);
  /** Whether PixiJS renders this object and its descendants. Defaults to true. */
  readonly visible = input(true);
  /** Color multiplied into the rendered object. Defaults to white. */
  readonly tint = input<ColorSource>(0xffffff);

  /** Takes ownership of the display and records the inputs functional setup may replace. */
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
  /** Creates the owned container for a parent to attach through add(). */
  constructor() {
    super(new Container());
  }
}

/** A game object backed by a PixiJS Sprite. */
export class SpriteObject extends PixiObject<Sprite> {
  /** The texture to render. Defaults to PixiJS's empty texture. The caller owns texture cleanup. */
  readonly texture = input<Texture>(Texture.EMPTY);
  /** Uniform or per-axis anchor as a fraction of the texture size. Defaults to zero (top left). */
  readonly anchor = input<number | PointData>(0);

  /** Creates an empty sprite and binds its texture and anchor to the object's inputs. */
  constructor() {
    super(new Sprite());

    const display: { anchor: number | PointData; texture: Texture } = this.display;

    declareDisplayBinding(this.texture, display, 'texture');
    declareDisplayBinding(this.anchor, display, 'anchor');
  }
}

/** A game object backed by PixiJS Text. */
export class TextObject extends PixiObject<Text> {
  /** Content to display. Defaults to an empty string. */
  readonly text = input('');
  /** Uses PixiJS defaults if no style or options are supplied. */
  readonly style = input<TextStyle | TextStyleOptions>({});

  /** Creates owned text and binds it to the app's text resolution and the object's inputs. */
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
  private readonly requestRender = inject(RenderRequest, { optional: true });

  /** Runs after clearing the graphics, on initialization and when tracked signals change. Defaults to no drawing. */
  readonly draw = input<(graphics: Graphics) => void>(emptyDraw);

  /** Creates the owned graphics. The first draw occurs after initialization. */
  constructor() {
    super(new Graphics());
  }

  private readonly drawEffect = effect(() => {
    this.requestRender?.();
    this.display.clear();
    this.draw.value(this.display);
  });
}
