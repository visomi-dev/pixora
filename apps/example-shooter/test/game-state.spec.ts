import { createEventBus, createInjector, EventBus, runInInjectionContext, Scope } from 'pixora';
import { expect, test } from 'vitest';

import { type Body, circlesTouch, GameState, type PlayEvents } from '../src/game-state.js';
import { STARTING_LIVES } from '../src/settings.js';
import { WAVES } from '../src/waves.js';

function setup() {
  const scope = new Scope();
  const bus = createEventBus<PlayEvents>(scope);
  const injector = createInjector([{ provide: EventBus, useValue: bus }]);
  const game = runInInjectionContext(injector, () => new GameState());
  const active = new Set<Body>();

  bus.on('spawn', (body) => active.add(body), scope);
  bus.on('remove', (body) => active.delete(body), scope);
  game.start();

  return { game, active, bus, scope };
}

test('uses circle edges for hits and expires pulses that leave the field', () => {
  expect(circlesTouch(3, 4, 5)).toBe(true);
  expect(circlesTouch(4, 4, 5)).toBe(false);

  const { game, active, scope } = setup();

  game.advance(16, { axis: 0, fire: true });
  expect([...active].map(({ kind }) => kind)).toEqual(['pulse']);
  game.advance(850, { axis: 0, fire: false });
  expect(active.size).toBe(0);
  scope.dispose();
});

test('scores lanterns and shards, splits pink glass, and clears all three waves', () => {
  const { game, active, bus, scope } = setup();
  const hits: PlayEvents['burst'][] = [];
  const waves: PlayEvents['wave'][] = [WAVES[0]];
  let shards = 0;

  bus.on('burst', (hit) => hits.push(hit), scope);
  bus.on('wave', (wave) => waves.push(wave), scope);
  bus.on(
    'spawn',
    (body) => {
      if (body.kind === 'shard') {
        shards++;
      }
    },
    scope,
  );

  for (let frame = 0; frame < 3600 && !game.outcome.value; frame++) {
    const target = [...active].find((body) => body.kind !== 'pulse');

    // Lead the falling target by roughly one pulse flight.
    const x = target && target.origin.x + Math.sin((target.age + 0.47) * 1.35) * target.curve;

    game.advance(16, { axis: 0, fire: true, target: x });
  }

  expect(waves).toEqual(WAVES);
  expect(shards).toBe(2 * hits.filter(({ kind }) => kind === 'splitter').length);
  expect(shards).toBeGreaterThan(0);
  expect(hits).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: 'lantern', points: 100 }),
      expect.objectContaining({ kind: 'splitter', points: 150 }),
      expect.objectContaining({ kind: 'shard', points: 50 }),
      expect.objectContaining({ kind: 'ember', points: 200 }),
    ]),
  );
  expect(game.score.value).toBe(hits.reduce((score, hit) => score + hit.points, 0));
  expect(game.lives.value).toBe(STARTING_LIVES);
  expect(game.outcome.value).toBe('victory');
  scope.dispose();
});

test('loses lives to breaches, reports damage, and ends an abandoned patrol', () => {
  const { game, active, bus, scope } = setup();
  const lives: number[] = [];

  bus.on('damage', () => lives.push(game.lives.value), scope);
  game.advance(12_000, { axis: 0, fire: false });

  expect(lives).toEqual([2, 1, 0]);
  expect(game.outcome.value).toBe('gameOver');
  expect(game.score.value).toBe(0);
  expect([...active].every((body) => body.age < 6)).toBe(true);
  scope.dispose();
});

test('moves the same distance over equal elapsed time and clamps the ship to the field', () => {
  const first = setup();
  const second = setup();
  const right = { axis: 1, fire: false };

  first.game.advance(210, right);

  for (let frame = 0; frame < 7; frame++) {
    second.game.advance(30, right);
  }

  expect(first.game.shipX.value).toBeCloseTo(second.game.shipX.value);
  first.game.advance(1500, right);
  expect(first.game.shipX.value).toBe(396);
  first.scope.dispose();
  second.scope.dispose();
});
