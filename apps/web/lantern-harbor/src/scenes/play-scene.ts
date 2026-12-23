import {
  computed,
  ContainerObject,
  EventBus,
  GraphicsObject,
  inject,
  Layout,
  signal,
  TextObject,
  tween,
  Viewport,
  VirtualButton,
  VirtualJoystick,
} from 'pixora';

import { drawBody, drawShip } from '../flight-art';
import { DragToSteer } from '../flight-controls';
import { type Body, GameState, type PlayEvents } from '../game-state';
import { BREACH_Y, HEIGHT, SHIP_Y, TouchControls, WIDTH } from '../settings';
import { addButton, addLabel, AMBER, LINE, MINT, MUTED, textStyle } from '../ui';
import { WAVES } from '../waves';

import { HarborScene } from './harbor-scene';

const footerHeight = 100;
const footerY = HEIGHT - footerHeight;

export class PlayScene extends HarborScene {
  private readonly layout = inject(Layout);
  private readonly viewport = inject(Viewport);
  private readonly state = inject(GameState);
  private readonly events = inject<EventBus<PlayEvents>>(EventBus);
  private readonly touch = inject(TouchControls);
  private readonly drawing = new Map<Body, GraphicsObject>();
  private readonly left = computed(() => this.keyboard.isHeld('ArrowLeft').value || this.keyboard.isHeld('KeyA').value);
  private readonly right = computed(
    () => this.keyboard.isHeld('ArrowRight').value || this.keyboard.isHeld('KeyD').value,
  );
  private readonly fire = this.keyboard.isHeld('Space');
  private readonly waveNotice = signal('');
  private readonly waveAlpha = signal(0);
  private readonly shipAlpha = signal(1);
  private readonly alarmAlpha = signal(0);

  private joystick?: VirtualJoystick;
  private fireButton?: VirtualButton;
  private drag?: DragToSteer;
  private shotRequested = false;

  override onEnter(): void {
    this.state.start();
  }

  override onPause(): void {
    this.drag?.reset();
    this.shotRequested = false;
  }

  override onUpdate(dt: number): void {
    const target = this.drag?.read();
    const keys = Number(this.right.value) - Number(this.left.value);
    const axis = keys || (this.joystick?.direction.value.x ?? 0);
    const fire =
      this.shotRequested || this.fire.value || (this.fireButton?.pressed.value ?? false) || target !== undefined;

    this.state.advance(dt, { axis, fire, target });
    this.shotRequested = false;

    const outcome = this.state.outcome.value;

    if (!outcome) {
      return;
    }

    const score = this.state.score.value;

    this.best.value.value = Math.max(score, this.best.value.value);
    void this.nav.go(outcome, { score, wave: this.state.wave.value + 1 });
  }

  protected override compose(): void {
    this.add(GraphicsObject, {
      inputs: {
        draw: (g) => {
          g.rect(0, 0, WIDTH, 101).fill(0x0b1e2d).rect(0, footerY, WIDTH, footerHeight).fill(0x0b1e2d);
          g.moveTo(0, 100)
            .lineTo(WIDTH, 100)
            .moveTo(0, footerY)
            .lineTo(WIDTH, footerY)
            .stroke({ color: LINE, width: 1 });
          for (let x = 12; x < WIDTH; x += 16) {
            g.moveTo(x, BREACH_Y).lineTo(x + 8, BREACH_Y);
          }

          g.stroke({ color: AMBER, alpha: 0.55, width: 1 });
          g.rect(6, 105, WIDTH - 12, 528).stroke({ color: 0x5a9b9d, alpha: 0.19, width: 1 });
        },
      },
    });

    const field = this.add(ContainerObject);

    field.add(GraphicsObject, { inputs: { x: this.state.shipX, y: SHIP_Y, alpha: this.shipAlpha, draw: drawShip } });
    this.add(GraphicsObject, {
      inputs: {
        alpha: this.alarmAlpha,
        draw: (g) => g.rect(8, 107, WIDTH - 16, 524).stroke({ color: AMBER, width: 4 }),
      },
    });

    if (this.touch) {
      this.drag = this.add(DragToSteer);
    }

    this.addHud();
    this.events.on(
      'spawn',
      (body) => {
        this.drawing.set(
          body,
          field.add(GraphicsObject, {
            inputs: { x: body.x, y: body.y, draw: (g) => drawBody(g, body.kind) },
          }),
        );
      },
      this.scope,
    );
    this.events.on(
      'remove',
      (body) => {
        this.drawing.get(body)?.destroy();
        this.drawing.delete(body);
      },
      this.scope,
    );
    this.events.on('burst', ({ x, y, points }) => this.burst(field, x, y, points), this.scope);
    this.events.on('wave', ({ name }) => this.announce(name), this.scope);
    this.events.on('damage', () => this.flashDamage(), this.scope);

    this.keyboard.onDown((code) => {
      if (code === 'Escape' || code === 'KeyP') {
        void this.nav.pause();
      } else if (code === 'Space') {
        this.shotRequested = true;
      }
    }, this.scope);
  }

  private addHud(): void {
    const score = computed(() => this.state.score.value.toString().padStart(4, '0'));
    const wave = computed(() => `WAVE  ${this.state.wave.value + 1} / ${WAVES.length}`);

    const hud = this.layout.root(this, { snap: true, padding: { left: 19, right: 19 } });
    const scoreGroup = this.add(ContainerObject);
    const scores = hud.add(scoreGroup, { offset: { y: 17 }, direction: 'column', gap: 4 });

    addLabel(scoreGroup, scores, { text: 'SCORE', size: 10, color: MUTED });
    addLabel(scoreGroup, scores, { text: score, size: 20 });

    const statusGroup = this.add(ContainerObject);
    const status = hud.add(statusGroup, {
      anchor: { x: 'center' },
      offset: { y: 19 },
      direction: 'column',
      gap: 7,
      align: 'center',
    });

    addLabel(statusGroup, status, { text: wave, size: 11, color: MINT });
    const lives = statusGroup.add(ContainerObject);
    const diamonds = status.add(lives, { direction: 'row', gap: 9 });

    for (let i = 0; i < 3; i++) {
      diamonds.add(
        lives.add(GraphicsObject, {
          inputs: {
            draw: (g) =>
              g
                .poly([7, 0, 14, 7, 7, 14, 0, 7])
                .fill(i < this.state.lives.value ? MINT : 0x182f3f)
                .stroke({ color: MINT, width: 1 }),
          },
        }),
      );
    }

    addButton(
      this,
      hud,
      { label: 'Pause', width: 102, height: 46, onTap: () => void this.nav.pause() },
      {
        anchor: { x: 'end' },
        offset: { y: 15 },
      },
    );
    addLabel(
      this,
      hud,
      { text: 'TIDE LINE', size: 9, color: AMBER },
      {
        anchor: { x: 'end' },
        offset: { y: BREACH_Y + 5 },
      },
    );
    const fading = this.add(ContainerObject, { inputs: { alpha: this.waveAlpha } });
    const notice = this.layout.root(fading, { snap: true });

    addLabel(
      fading,
      notice,
      {
        text: this.waveNotice,
        size: 19,
        align: 'center',
        stroke: { color: 0x0b1e2d, width: 4 },
      },
      { anchor: { x: 'center' }, offset: { y: 126 } },
    );

    if (this.touch) {
      // Keep the touch targets at least 44 CSS pixels when the footer can accommodate them.
      const size = computed(() => Math.min(footerHeight - 16, Math.max(72, Math.ceil(44 / this.viewport.scale.value))));
      const offset = computed(() => ({ y: (size.value - footerHeight) / 2 }));

      this.joystick = this.add(VirtualJoystick, { inputs: { size } });
      this.fireButton = this.add(VirtualButton, { inputs: { size, label: 'FIRE' } });
      hud.add(this.joystick, { anchor: { y: 'end' }, offset });
      hud.add(this.fireButton, { anchor: { x: 'end', y: 'end' }, offset });
      addLabel(
        this,
        hud,
        { text: 'STICK TO STEER\nHOLD FIRE TO SHOOT', align: 'center', size: 10, color: MUTED },
        { anchor: { x: 'center', y: 'end' }, offset: { y: -38 } },
      );
    } else {
      addLabel(
        this,
        hud,
        {
          text: 'A / D   STEER     ·     SPACE   FIRE     ·     ESC   PAUSE',
          align: 'center',
          size: 11,
          color: MUTED,
        },
        { anchor: { x: 'center', y: 'end' }, offset: { y: -45 } },
      );
    }
  }

  private announce(name: string): void {
    this.waveNotice.value = name;
    this.waveAlpha.value = 0;
    tween(
      this.waveAlpha,
      [
        { to: 1, durationMs: 240, easing: 'ease-out' },
        { to: 0, delayMs: 650, durationMs: 260 },
      ],
      this.scope,
    );
  }

  private flashDamage(): void {
    this.shipAlpha.value = 0.25;
    this.alarmAlpha.value = 0.9;
    tween(this.shipAlpha, { to: 1, durationMs: 650 }, this.scope);
    tween(this.alarmAlpha, { to: 0, durationMs: 450 }, this.scope);
  }

  private burst(field: ContainerObject, x: number, y: number, points: number): void {
    const progress = signal(0);
    const flash = field.add(ContainerObject, {
      inputs: { x, y, alpha: computed(() => 1 - progress.value) },
    });

    flash.add(GraphicsObject, {
      inputs: { draw: (g) => g.circle(0, 0, 6 + progress.value * 28).stroke({ color: MINT, width: 1.75 }) },
    });

    if (points) {
      const pointsLabel = flash.add(TextObject, {
        inputs: { text: `+${points}`, y: -21, style: textStyle({ size: 11, align: 'center' }) },
      });

      pointsLabel.display.anchor.set(0.5);
    }

    tween(progress, { to: 1, durationMs: 310, easing: 'ease-out', onComplete: () => flash.destroy() }, flash.scope);
  }
}
