import { maxPlayers, protocolVersion } from '@pixora/shared-protocol';
import { expect, it } from 'vitest';

import { Room } from './room';

const roomId = 'plaza';
const matchId = 'aa3acae9-5678-485d-badf-eeb34d043602';

it('applies only the latest input on each tick and ignores stale input', () => {
  const room = new Room(roomId, matchId);

  room.join('a');
  room.move('a', { version: protocolVersion, roomId, sequence: 1, direction: 'left' });
  room.move('a', { version: protocolVersion, roomId, sequence: 2, direction: 'right' });
  room.move('a', { version: protocolVersion, roomId, sequence: 1, direction: 'left' });

  expect(room.advance()).toMatchObject({ tick: 1, players: [{ x: 56, y: 90, distance: 8 }] });
  expect(room.advance()).toMatchObject({ tick: 2, players: [{ x: 56, y: 90, distance: 8 }] });
});

it('clamps movement and keeps departed players in the closing snapshot', () => {
  const room = new Room(roomId, matchId);

  room.join('a');
  room.join('b');

  for (let sequence = 0; sequence < 10; sequence++) {
    room.move('a', { version: protocolVersion, roomId, sequence, direction: 'left' });
    room.advance();
  }

  room.leave('a');

  expect(room.advance().players.map(({ id }) => id)).toEqual(['b']);

  room.leave('b');

  expect(room.empty).toBe(true);
  expect(room.close()).toMatchObject({ peakPlayers: 2, players: [{ x: 8, distance: 40 }, { distance: 0 }] });
});

it('bounds the number of participants recorded per match', () => {
  const room = new Room(roomId, matchId);

  for (let id = 0; id < maxPlayers; id++) {
    expect(room.join(String(id))).toBe(true);
  }

  expect(room.join('extra')).toBe(false);
});
