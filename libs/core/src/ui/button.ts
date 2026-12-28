import { computed } from '@preact/signals-core';
import { type FillInput, Rectangle, Sprite, Text, TextStyle, type TextStyleOptions, Texture } from 'pixi.js';

import { RenderRequest } from '../app/render-request';
import { bindTextResolution, FontVersion } from '../app/text-resolution';
import { inject } from '../di/injector';
import { injectPointer } from '../input/inject-pointer';
import { input } from '../objects/input';
import { effect } from '../reactive/effect';

import { ButtonAccessibility } from './button-accessibility';
import { Panel, type PanelArt, validatePanelArt } from './panel';

/** Visual state with disabled taking precedence over pressed, then hovered, then idle. */
export type ButtonState = 'idle' | 'hovered' | 'pressed' | 'disabled';

/**
 * A captioned button with a focus ring and support for pointer, keyboard, and screen reader activation.
 * Only the topmost modal's buttons are reachable while it is open. Tab continues into the surrounding page.
 */
export class Button extends Panel {
  private readonly pointer = injectPointer();
  private readonly registerAccessibility = inject(ButtonAccessibility);
  private readonly requestContentRender = inject(RenderRequest, { optional: true });
  private readonly fontVersion = inject(FontVersion);
  private readonly hit = new Rectangle();
  private readonly caption = this.display.addChild(new Text({ anchor: 0.5 }));
  private readonly armed = new Set<number>();

  private captionAppearance?: { source: TextStyle | TextStyleOptions; style: TextStyle; fontVersion: number };
  private iconSprite?: Sprite;
  private released = false;

  /** Intrinsic and standalone width in logical units. Defaults to 160. */
  override readonly width = input(160);
  /** Intrinsic and standalone height in logical units. Defaults to 44. */
  override readonly height = input(44);
  /** Required caption. Use an empty string and supply accessibleName for an icon-only button. */
  readonly label = input.required<string>();
  /**
   * Name read by assistive technology. Supply a descriptive name for an icon such as “×”.
   * Defaults to the current `label`.
   */
  readonly accessibleName = input<string | undefined>(undefined);
  /** Caption style. Defaults to white text at 16 logical pixels. */
  readonly textStyle = input<TextStyle | TextStyleOptions>({ fill: 0xffffff, fontSize: 16 });
  /** Optional icon before the caption. The caller owns the texture. */
  readonly icon = input<Texture | undefined>(undefined);
  /** Longest side of the icon in logical units. Defaults to 24. */
  readonly iconSize = input(24);
  /** Runs after an enabled pointer tap, Enter or Space activation, or assistive technology click. */
  readonly onTap = input.required<() => void>();
  /** Blocks activation, skips the button in Tab order, and changes the cursor and fill. Defaults to false. */
  readonly disabled = input(false);
  /** Fill while hovered. Defaults to 0x324d69. */
  readonly hoverFill = input<FillInput>(0x324d69);
  /** Fill while pressed. Defaults to 0x152438. */
  readonly pressedFill = input<FillInput>(0x152438);
  /** Fill while disabled. Defaults to 0x4d535c. */
  readonly disabledFill = input<FillInput>(0x4d535c);
  /** Art while hovered. Defaults to the art input. */
  readonly hoverArt = input<PanelArt | undefined>(undefined);
  /** Art while pressed. Defaults to the art input. */
  readonly pressedArt = input<PanelArt | undefined>(undefined);
  /** Art while disabled. Defaults to the art input. */
  readonly disabledArt = input<PanelArt | undefined>(undefined);
  /** Visual state derived from scoped pointer input. */
  readonly state = computed<ButtonState>(() => {
    if (this.disabled.value) {
      return 'disabled';
    }

    if (this.pointer.pressed.value) {
      return 'pressed';
    }

    return this.pointer.hovered.value ? 'hovered' : 'idle';
  });

  /** Creates the owned caption and gives the whole allocated box one hit area. */
  constructor() {
    super();
    // Pixora supplies this display's native button. Pixi accessibility stays available to other displays.
    this.display.accessible = false;
    this.display.hitArea = this.hit;
    this.display.interactiveChildren = false;
    this.scope.onDestroy(() => this.caption.destroy());
    this.scope.onDestroy(() => {
      if (!this.iconSprite) {
        return;
      }

      this.iconSprite.texture = Texture.EMPTY;
      this.iconSprite.destroy();
    });
    bindTextResolution(this.caption);
  }

  /** Connects scoped pointer and accessible activation after required inputs are available. */
  override onInit(): void {
    this.registerAccessibility(this);
    this.pointer.onDrag(({ phase, pointerId }) => {
      if (phase === 'start' && !this.disabled.value) {
        this.armed.add(pointerId);
      } else if (phase === 'end') {
        this.released = this.armed.delete(pointerId);
      } else if (phase === 'cancel') {
        this.armed.delete(pointerId);
      }
    });
    this.pointer.onTap(() => {
      if (this.released && !this.disabled.value) {
        this.onTap.value();
      }
    });
  }

  /** Uses the fill for the current interaction state, falling back to the panel fill when idle. */
  protected override get backgroundFill(): FillInput {
    switch (this.state.value) {
      case 'disabled':
        return this.disabledFill.value;
      case 'pressed':
        return this.pressedFill.value;
      case 'hovered':
        return this.hoverFill.value;
      default:
        return super.backgroundFill;
    }
  }

  /** Uses the art for the current interaction state, falling back to the panel art. */
  protected override get backgroundArt(): PanelArt | undefined {
    const idle = super.backgroundArt;
    const hovered = validatePanelArt(this.hoverArt.value, 'button hoverArt');
    const pressed = validatePanelArt(this.pressedArt.value, 'button pressedArt');
    const disabled = validatePanelArt(this.disabledArt.value, 'button disabledArt');

    switch (this.state.value) {
      case 'hovered':
        return hovered ?? idle;
      case 'pressed':
        return pressed ?? idle;
      case 'disabled':
        return disabled ?? idle;
      default:
        return idle;
    }
  }

  /** Redraws fallback fills while state art or an icon is configured. */
  protected override get redrawBackground(): boolean {
    return Boolean(this.hoverArt.value ?? this.pressedArt.value ?? this.disabledArt.value ?? this.icon.value);
  }

  private applyCaptionStyle(fontVersion: number): TextStyle {
    const source = this.textStyle.value;
    const current = this.captionAppearance;

    if (current?.source === source && current.fontVersion === fontVersion) {
      return current.style;
    }

    const style = source instanceof TextStyle ? source : new TextStyle(source);

    // A fresh style key refreshes Pixi's cached measurements and rendered texture after fonts change.
    this.caption.style = fontVersion ? style.clone() : style;
    this.captionAppearance = { source, style, fontVersion };

    return style;
  }

  private readonly updateHitArea = effect(() => {
    const { width, height } = this.boxSize.value;

    this.hit.width = width;
    this.hit.height = height;
  });

  private readonly updateContent = effect(() => {
    const { width, height } = this.boxSize.value;
    const { caption } = this;
    const label = this.label.value;
    const texture = this.icon.value;
    const fontVersion = texture && label ? this.fontVersion.value : 0;

    caption.text = label;
    const style = this.applyCaptionStyle(fontVersion);

    if (!texture) {
      caption.position.set(width / 2, height / 2);
      caption.visible = true;

      if (this.iconSprite) {
        this.iconSprite.visible = false;
        this.iconSprite.texture = Texture.EMPTY;
      }

      if (this.iconSprite || this.art.value || this.redrawBackground) {
        this.requestContentRender?.();
      }

      return;
    }

    const size = this.iconSize.value;
    const icon = (this.iconSprite ??= this.display.addChild(new Sprite({ anchor: 0.5, eventMode: 'none' })));

    icon.texture = texture;
    caption.visible = label !== '';

    const positionContent = () => {
      const longestSide = Math.max(texture.width, texture.height);

      icon.visible = Number.isFinite(size) && size > 0 && longestSide > 0;
      icon.scale.set(icon.visible ? size / longestSide : 0);
      const gap = icon.visible && label ? 8 : 0;

      icon.position.set((width - (label ? caption.width : 0) - gap) / 2, height / 2);
      caption.position.set((width + icon.width + gap) / 2, height / 2);
      this.requestContentRender?.();
    };

    const updateStyle = () => {
      if (fontVersion) {
        caption.style = style.clone();
      }

      positionContent();
    };

    positionContent();
    style.on('update', updateStyle);
    texture.on('update', positionContent);

    return () => {
      style.off('update', updateStyle);
      texture.off('update', positionContent);
    };
  });

  private readonly updateDisabled = effect(() => {
    const disabled = this.disabled.value;

    this.display.cursor = disabled ? 'default' : 'pointer';

    if (disabled) {
      this.armed.clear();
    }
  });
}
