import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { mountFixture, nextFrame, rootOf, stubTextCanvas } from '../../../../libs/core/test/app-fixture';

// eslint-disable-next-line import-x/order -- Register the renderer fixture before importing Pixora.
import { type App, Assets, Container, DOMAdapter, Texture } from 'pixora';

import { createGame } from '../src/game';
import { GameState } from '../src/game-state';
import { type Screens } from '../src/navigation';
import { BestScore, STARTING_LIVES } from '../src/settings';

let app: App<Screens> | undefined;

beforeAll(async () => {
  await Assets.init({ skipDetections: true });
});

afterEach(() => {
  app?.destroy();
});

async function openGame() {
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

  const fixture = mountFixture();
  const game = await createGame(fixture.mount, false);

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
