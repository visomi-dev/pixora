import { computed, type ReadonlySignal, type Signal, signal } from '@preact/signals-core';
import { Circle, type ColorSource, type Graphics } from 'pixi.js';

import { layoutBoxes } from '../layout/layout-box';
import { input } from '../objects/input';
import { ContainerObject, GraphicsObject, TextObject } from '../objects/pixi-objects';
import { effect } from '../reactive/effect';

import { injectPointer, type PointerDrag } from './inject-pointer';

/** Names of the four built-in gamepad buttons. */
export type GamepadButton = 'fire' | 'jump' | 'action1' | 'action2';

/**
 * Configures a named button in a {@link VirtualGamepad}. The label and color override its default styling.
 *
 * @example
 * ```ts
 * import { type GamepadButtonConfig } from 'pixora';
 *
 * const buttons: readonly GamepadButtonConfig[] = [{ name: 'dash', label: 'Dash', color: 0x4c6da1 }];
 * ```
 */
export type GamepadButtonConfig = Readonly<{
  /** Unique name reported by `buttonsPressed`. */
  name: string;
  /** Short caption displayed in place of the glyph. */
  label?: string;
  /** Fill color. Built-in names have their own defaults. */
  color?: ColorSource;
}>;

/** Normalized axes, direction angle in radians, and distance from center between zero and one. */
export type JoystickDirection = Readonly<{
  /** Horizontal axis, positive to the right. Zero inside the dead zone. */
  x: number;
  /** Vertical axis, positive down. Zero inside the dead zone. */
  y: number;
  /** Angle from the positive x-axis in radians. Zero inside the dead zone. */
  angle: number;
  /** Distance in joystick travel units clamped to one, including travel inside the dead zone. */
  magnitude: number;
}>;

const neutral: JoystickDirection = Object.freeze({ x: 0, y: 0, angle: 0, magnitude: 0 });
const defaultButtonColor = 0xb14e55;
const buttonStyles = new Map<string, { color: number; glyph?: readonly number[] }>([
  ['fire', { color: defaultButtonColor }],
  ['jump', { color: 0x3f876b, glyph: [0, -1, 1, 0.8, -1, 0.8] }],
  ['action1', { color: 0x4c6da1, glyph: [-0.8, -0.8, 0.8, -0.8, 0.8, 0.8, -0.8, 0.8] }],
  ['action2', { color: 0x8865a3, glyph: [0, -1, 1, 0, 0, 1, -1, 0] }],
]);
const defaultButtons = [...buttonStyles.keys()].map((name) => ({ name }));

function drawPad(graphics: Graphics, radius: number, color: ColorSource): void {
  graphics.circle(0, 0, radius).fill({ color, alpha: 0.85 }).stroke({ color: 0x8894a6, width: 2 });
}

abstract class VirtualControl extends ContainerObject {
  private readonly hit = new Circle();

  /** Scoped pointer input on the control's circular hit area. */
  protected readonly pointer = injectPointer();

  /** Diameter and intrinsic layout width and height, in local units. */
  readonly size;
  /** Horizontal and vertical distance from the origin to the center. */
  protected readonly center = computed(() => this.size.value / 2);

  /** Creates the hit area and registers an intrinsic square with layout. */
  protected constructor(size: number) {
    super();
    this.size = input(size);
    this.display.hitArea = this.hit;
    this.display.interactiveChildren = false;
    layoutBoxes.set(this.display, {
      size: () => ({ width: this.size.value, height: this.size.value }),
      padding: () => 0,
      apply: () => undefined,
    });
    this.scope.onDestroy(() => layoutBoxes.delete(this.display));
  }

  private readonly resizeHitArea = effect(() => {
    this.hit.x = this.hit.y = this.hit.radius = this.center.value;
  });
}

/**
 * An on-screen joystick. Set `x` and `y` to position its top-left corner, or add it to a layout slot.
 * The `size` input sets both the width and height of its layout box and defaults to 80 local units.
 *
 * @example
 * ```ts
 * import { defineScene, inject, Layout, onInit, VirtualJoystick } from 'pixora';
 *
 * const Screen = defineScene((host) => {
 *   const layout = inject(Layout);
 *   onInit(() => {
 *     const stick = host.add(VirtualJoystick, { inputs: { size: 72 } });
 *     layout.root(host, { padding: 16 }).add(stick, { anchor: { y: 'end' } });
 *     console.log(stick.direction.value.x);
 *   });
 * });
 * ```
 */
export class VirtualJoystick extends VirtualControl {
  private readonly position = signal(neutral);

  private owner?: number;

  /** Current axes, angle, and magnitude. Resets when the scene loses input. */
  readonly direction = computed(() => (this.pointer.pressed.value ? this.position.value : neutral));

  /** Creates an 80-unit joystick when no size input is supplied. */
  constructor() {
    super(80);
  }

  /** Draws the base and knob and starts listening for drags. */
  override onInit(): void {
    const travel = computed(() => this.size.value * 0.3);

    this.add(GraphicsObject, {
      inputs: { x: this.center, y: this.center, draw: (graphics) => drawPad(graphics, this.center.value, 0x303e54) },
    });
    this.add(GraphicsObject, {
      inputs: {
        x: computed(() => this.center.value + this.direction.value.x * travel.value),
        y: computed(() => this.center.value + this.direction.value.y * travel.value),
        draw: (graphics) => drawPad(graphics, this.size.value * 0.2, 0xa4d5ff),
      },
    });

    this.pointer.onDrag((event) => this.move(event));
  }

  private move(event: PointerDrag): void {
    if (event.phase === 'start' && this.owner === undefined) {
      this.owner = event.pointerId;
    }

    if (event.pointerId !== this.owner) {
      return;
    }

    if (event.phase === 'end' || event.phase === 'cancel') {
      this.owner = undefined;
      this.position.value = neutral;

      return;
    }

    const x = event.x - this.center.value;
    const y = event.y - this.center.value;
    const length = Math.hypot(x, y);
    const radius = this.size.value * 0.3;
    const magnitude = radius > 0 ? Math.min(length / radius, 1) : 0;

    this.position.value =
      magnitude > 0.3
        ? {
            x: (x / length) * magnitude,
            y: (y / length) * magnitude,
            angle: Math.atan2(y, x),
            magnitude,
          }
        : { ...neutral, magnitude };
  }

  private readonly release = effect(() => {
    if (this.pointer.pressed.value) {
      return;
    }

    this.owner = undefined;
    this.position.value = neutral;
  });
}

/**
 * An on-screen button that stays pressed while held. Position its top-left corner with `x` and `y`,
 * or add it to a layout slot. The `size` input sets the width and height of its box and defaults to 50 local units.
 *
 * @example
 * ```ts
 * import { inject, Layout, Scene, VirtualButton } from 'pixora';
 *
 * class Screen extends Scene {
 *   private readonly layout = inject(Layout);
 *
 *   override onInit() {
 *     const fire = this.add(VirtualButton, { inputs: { label: 'FIRE' } });
 *     this.layout.root(this, { padding: 16 }).add(fire, { anchor: { x: 'end', y: 'end' } });
 *     console.log(fire.pressed.value);
 *   }
 * }
 * ```
 */
export class VirtualButton extends VirtualControl {
  /** Short text drawn in the center. Omit it to show a dot. */
  readonly label = input<string | undefined>(undefined);
  /** Fill color. Defaults to red (`0xb14e55`). */
  readonly color = input<ColorSource>(defaultButtonColor);
  /** True while held by any pointer. Resets when the scene loses input. */
  readonly pressed = this.pointer.pressed;

  /** Creates a 50-unit button when no size input is supplied. */
  constructor() {
    super(50);
  }

  /** Creates the owned button graphics and centered caption. */
  override onInit(): void {
    const markColor = computed(() => (this.pressed.value ? this.color.value : 0xffffff));

    this.add(GraphicsObject, {
      inputs: {
        x: this.center,
        y: this.center,
        draw: (graphics) => {
          drawPad(graphics, this.center.value, this.pressed.value ? 0xffffff : this.color.value);

          if (this.label.value !== undefined) {
            return;
          }

          const glyph = this.glyph;
          const radius = this.size.value * 0.18;

          if (glyph) {
            graphics.poly(glyph.map((coordinate) => coordinate * radius));
          } else {
            graphics.circle(0, 0, radius);
          }

          graphics.fill(markColor.value);
        },
      },
    });

    this.add(TextObject, {
      inputs: {
        x: this.center,
        y: this.center,
        text: computed(() => this.label.value ?? ''),
        visible: computed(() => this.label.value !== undefined),
        style: computed(() => ({
          fill: markColor.value,
          fontFamily: 'system-ui',
          fontSize: Math.max(1, this.size.value * 0.22),
          fontWeight: 'bold' as const,
        })),
      },
    }).display.anchor.set(0.5);
  }

  /** Centered polygon for a button without a label. The default draws a dot. */
  protected get glyph(): readonly number[] | undefined {
    return undefined;
  }
}

class NamedButton extends VirtualButton {
  readonly name = input.required<string>();

  protected override get glyph(): readonly number[] | undefined {
    return buttonStyles.get(this.name.value)?.glyph;
  }
}

type MountedButton = {
  control: VirtualButton;
  placement: Signal<{ config: GamepadButtonConfig; index: number }>;
};

/**
 * An on-screen joystick with configurable buttons. Use the `x` and `y` inputs to position the group together.
 * The joystick and buttons reset when the scene loses input.
 *
 * @remarks
 * Add {@link VirtualJoystick} and {@link VirtualButton} separately to position the controls independently.
 *
 * @example
 * ```ts
 * import { Scene, VirtualGamepad } from 'pixora';
 *
 * class Screen extends Scene {
 *   override onInit() {
 *     const pad = this.add(VirtualGamepad, {
 *       inputs: { x: 12, y: 12, buttons: [{ name: 'fire' }, { name: 'dash', label: 'Dash' }] },
 *     });
 *     console.log(pad.direction.value, pad.buttonsPressed.value.has('dash'));
 *   }
 * }
 * ```
 */
export class VirtualGamepad extends ContainerObject {
  private readonly stick = signal<VirtualJoystick | undefined>(undefined);
  private readonly controls = signal<ReadonlyMap<string, MountedButton>>(new Map());

  /** Diameter of the joystick base in local units. Defaults to 80. */
  readonly joystickSize = input(80);
  /** Diameter of each button in local units. Defaults to 50. */
  readonly buttonSize = input(50);
  /**
   * A list of {@link GamepadButtonConfig} entries in display order. Names must be unique.
   * Defaults to `fire`, `jump`, `action1`, and `action2`. Pass `[]` for a joystick alone.
   * Updating the list keeps held state for names that remain.
   */
  readonly buttons = input<readonly GamepadButtonConfig[]>(defaultButtons);
  /** Current joystick axes, angle, and magnitude. */
  readonly direction = computed(() => this.stick.value?.direction.value ?? neutral);
  /** Names of configured buttons held by at least one pointer. */
  readonly buttonsPressed: ReadonlySignal<ReadonlySet<string>> = computed(() => {
    const pressed = new Set<string>();

    for (const [name, { control }] of this.controls.value) {
      if (control.pressed.value) {
        pressed.add(name);
      }
    }

    return pressed;
  });

  /** Creates the joystick. Buttons follow the configured list and current size inputs. */
  override onInit(): void {
    this.stick.value = this.add(VirtualJoystick, { inputs: { size: this.joystickSize } });
  }

  private readonly updateButtons = effect(() => {
    const configs = this.buttons.value;
    const names = new Set<string>();

    for (const { name } of configs) {
      if (names.has(name)) {
        throw new Error(`Duplicate VirtualGamepad button name: "${name}".`);
      }

      names.add(name);
    }

    const previous = this.controls.peek();
    const next = new Map<string, MountedButton>();

    for (const [index, config] of configs.entries()) {
      const mounted = previous.get(config.name);

      if (mounted) {
        mounted.placement.value = { config, index };
        next.set(config.name, mounted);
        continue;
      }

      const placement = signal({ config, index });
      const defaultColor = buttonStyles.get(config.name)?.color ?? defaultButtonColor;
      const control = this.add(NamedButton, {
        inputs: {
          size: this.buttonSize,
          x: computed(() => this.joystickSize.value + 12 + this.buttonSize.value * (placement.value.index % 2) * 1.15),
          y: computed(() => this.buttonSize.value * Math.floor(placement.value.index / 2) * 1.15),
          name: config.name,
          label: computed(() => placement.value.config.label),
          color: computed(() => placement.value.config.color ?? defaultColor),
        },
      });

      next.set(config.name, { control, placement });
    }

    for (const [name, { control }] of previous) {
      if (!next.has(name)) {
        control.destroy();
      }
    }

    this.controls.value = next;
  });
}
