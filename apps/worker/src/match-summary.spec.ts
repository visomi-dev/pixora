import { matchJob, protocolVersion } from '@pixora/shared-protocol';
import { expect, it } from 'vitest';

import { workerConfig } from './config';
import { summarizeMatch } from './match-summary';

const match = {
  version: protocolVersion,
  roomId: 'plaza',
  matchId: 'aa3acae9-5678-485d-badf-eeb34d043602',
  tick: 12,
  peakPlayers: 3,
  players: [
    { id: 'b', x: 20, y: 20, distance: 8 },
    { id: 'c', x: 20, y: 20, distance: 32 },
    { id: 'a', x: 20, y: 20, distance: 8 },
  ],
};

it('ranks by distance and resolves ties consistently', () => {
  expect(summarizeMatch(matchJob, match)).toEqual({
    roomId: 'plaza',
    matchId: match.matchId,
    ticks: 12,
    peakPlayers: 3,
    leaderboard: [
      { id: 'c', distance: 32 },
      { id: 'a', distance: 8 },
      { id: 'b', distance: 8 },
    ],
  });
});

it('rejects invalid jobs and config', () => {
  expect(() => summarizeMatch('unknown', match)).toThrow('Invalid match-summary job');
  expect(() => summarizeMatch(matchJob, { ...match, version: 2 })).toThrow('Invalid match-summary job');
  expect(workerConfig.safeParse({}).success).toBe(false);
  expect(workerConfig.safeParse({ REDIS_URL: 'https://example.invalid' }).success).toBe(false);
  expect(workerConfig.safeParse({ REDIS_URL: 'redis://127.0.0.1:26379' }).success).toBe(true);
});
