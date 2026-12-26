import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import {
  mountFixture,
  nextFrame,
  pixiPointer,
  rootOf,
  stubTextCanvas,
  syncTransforms,
} from '../../../../../libs/core/test/app-fixture';

// eslint-disable-next-line import-x/order -- Register the renderer fixture before importing Pixora.
import { type App, Assets, Circle, Container, DOMAdapter, EventBoundary, Texture } from 'pixora';

import { createGame } from './game';
import { GameState } from './patrol/game-state';
import { type Screens } from './harbor/navigation';
import { BestScore, HEIGHT, STARTING_LIVES, WIDTH } from './shared/settings';

let app: App<Screens> | undefined;

beforeAll(async () => {
  await Assets.init({ skipDetections: true });
});

afterEach(() => {
  app?.destroy();
});

async function openGame(touch = false, viewportWidth?: number, viewportHeight?: number) {
  stubTextCanvas();
  // Only the renderer and browser asset decoding need substitutes in Node.
  vi.spyOn(DOMAdapter.get(), 'createCanvas').mockImplementation(
    (width, height) =>
      ({
        width,
        height,
        getContext: () => ({
          createLinearGradient: () => ({ addColorStop: vi.fn() }),
          fillRect: vi.fn(),
        }),
      }) as unknown as HTMLCanvasElement,
  );
  vi.spyOn(DOMAdapter.get(), 'getBaseUrl').mockReturnValue('http://example.test/');
  vi.spyOn(Assets.loader, 'load').mockImplementation(async (sources) =>
    Object.fromEntries(sources.map((source) => [typeof source === 'string' ? source : source.src, Texture.EMPTY])),
  );
  vi.spyOn(Assets, 'unload').mockResolvedValue(undefined);

  const fixture = mountFixture(viewportWidth, viewportHeight);
  const game = await createGame(fixture.mount, touch);

  app = game;
  void game.scenes.goTo('menu');

  await show(game, ['menu']);

  return { game, fixture };
}

async function show(game: App<Screens>, keys: readonly (keyof Screens)[]) {
  await vi.waitFor(
    () => {
      nextFrame(game);
      expect(game.scenes.stack.value).toEqual(keys);
    },
    { interval: 4 },
  );

  // Let transition completion handlers release the navigation guard.
  await Promise.resolve();
}

function press(game: App<Screens>, code: string) {
  const canvas = game.pixi.canvas;

  canvas.dispatchEvent(Object.assign(new Event('keydown'), { code }));
  canvas.dispatchEvent(Object.assign(new Event('keyup'), { code }));
  nextFrame(game);
}

test('opens instructions from the menu and returns with one canvas', async () => {
  const { game, fixture } = await openGame();
  const menu = rootOf(game).children[0];

  press(game, 'KeyI');

  await show(game, ['instructions']);

  expect(menu.destroyed).toBe(true);
  press(game, 'Escape');

  await show(game, ['menu']);

  expect(fixture.mounted.size).toBe(1);
  game.destroy();
  expect(fixture.mounted.size).toBe(0);
});

test('pauses the existing play scene modally and resumes its updates', async () => {
  const advance = vi.spyOn(GameState.prototype, 'advance');
  const { game } = await openGame();

  press(game, 'Enter');

  await show(game, ['play']);

  const scene = rootOf(game).children[0];

  press(game, 'Escape');

  await show(game, ['play', 'pause']);

  const updates = advance.mock.calls.length;

  nextFrame(game, 100);
  expect(advance).toHaveBeenCalledTimes(updates);
  press(game, 'Enter');

  await show(game, ['play']);

  expect(rootOf(game).children[0]).toBe(scene);
  expect(advance.mock.calls.length).toBeGreaterThan(updates);
});

test.each([
  [390, 844],
  [844, 390],
])('fits touch controls and keeps drag steering at %i × %i', async (width, height) => {
  const advance = vi.spyOn(GameState.prototype, 'advance');
  const { game } = await openGame(true, width, height);

  press(game, 'Enter');

  await show(game, ['play']);

  const boundary = new EventBoundary(game.pixi.stage);
  const scale = Math.min(width / WIDTH, height / HEIGHT);
  const left = (width - WIDTH * scale) / 2;
  const top = (height - HEIGHT * scale) / 2;

  syncTransforms(game.pixi.stage);

  const centerOf = (x: number) => {
    const display = boundary.hitTest(left + x * scale, top + 690 * scale);
    const hit = display.hitArea as Circle;

    expect(hit).toBeInstanceOf(Circle);
    const center = display.toGlobal(hit);
    const radius = hit.radius * scale;

    expect(radius * 2).toBeGreaterThanOrEqual(44);
    expect(center.x - radius).toBeGreaterThan(left);
    expect(center.x + radius).toBeLessThan(left + WIDTH * scale);
    expect(center.y - radius).toBeGreaterThan(top + 640 * scale);
    expect(center.y + radius).toBeLessThan(top + HEIGHT * scale);

    return center;
  };

  const stick = centerOf(60);
  const fire = centerOf(360);

  pixiPointer(boundary, 'pointerdown', 2, stick.x, stick.y);
  pixiPointer(boundary, 'pointermove', 2, stick.x + 32, stick.y);
  pixiPointer(boundary, 'pointerdown', 3, fire.x, fire.y);
  nextFrame(game);
  expect(advance).toHaveBeenLastCalledWith(expect.any(Number), { axis: 1, fire: true, target: undefined });
  pixiPointer(boundary, 'pointerup', 2, stick.x, stick.y);
  pixiPointer(boundary, 'pointerup', 3, fire.x, fire.y);
  nextFrame(game);
  expect(advance).toHaveBeenLastCalledWith(expect.any(Number), { axis: 0, fire: false, target: undefined });

  pixiPointer(boundary, 'pointerdown', 4, left + 200 * scale, top + 300 * scale);
  pixiPointer(boundary, 'pointermove', 4, left + 300 * scale, top + 300 * scale);
  nextFrame(game);
  expect(advance).toHaveBeenLastCalledWith(expect.any(Number), { axis: 0, fire: true, target: expect.closeTo(300) });
  pixiPointer(boundary, 'pointerup', 4, left + 300 * scale, top + 300 * scale);
  nextFrame(game);
  expect(advance).toHaveBeenLastCalledWith(expect.any(Number), { axis: 0, fire: false, target: undefined });
});

test('an idle patrol reaches game over and retry gets fresh lives and objects', async () => {
  const start = vi.spyOn(GameState.prototype, 'start');
  const { game } = await openGame();

  press(game, 'Enter');

  await show(game, ['play']);

  const scene = rootOf(game).children[0];

  for (let frame = 0; frame < 620; frame++) {
    nextFrame(game);
  }

  await show(game, ['gameOver']);

  expect(scene.destroyed).toBe(true);
  press(game, 'Enter');

  await show(game, ['play']);

  const [first, second] = start.mock.contexts as GameState[];

  expect(first.lives.value).toBe(0);
  expect(second.lives.value).toBe(STARTING_LIVES);
  expect(second.score.value).toBe(0);
});

test('a cleared final wave shows the victory scene and returns to the menu', async () => {
  const start = vi.spyOn(GameState.prototype, 'start');
  const { game } = await openGame();

  press(game, 'Enter');

  await show(game, ['play']);

  const state = start.mock.contexts[0] as GameState;

  state.score.value = 750;
  state.cleared.value = true;

  await show(game, ['victory']);

  expect(rootOf(game).children[0]).toBeInstanceOf(Container);
  press(game, 'Enter');

  await show(game, ['menu']);

  expect(rootOf(game).children).toHaveLength(1);
  expect(game.injector.get<BestScore>(BestScore).value.value).toBe(750);
});
