import { describe, expect, it } from 'vitest';

import { joinSchema, moveSchema, playerSchema, protocolVersion, snapshotSchema } from '../index';

describe('shared world protocol', () => {
  it('accepts a versioned join and rejects incompatible versions and room IDs', () => {
    expect(joinSchema.safeParse({ version: protocolVersion, roomId: 'harbor-1' }).success).toBe(true);
    expect(joinSchema.safeParse({ version: 2, roomId: 'harbor' }).success).toBe(false);
    expect(joinSchema.safeParse({ version: protocolVersion, roomId: '../harbor' }).success).toBe(false);
  });

  it('accepts directions and forbids client coordinates', () => {
    const input = { version: protocolVersion, roomId: 'harbor', sequence: 1, direction: 'up' };

    expect(moveSchema.safeParse(input).success).toBe(true);
    expect(moveSchema.safeParse({ ...input, x: 100 }).success).toBe(false);
    expect(moveSchema.safeParse({ ...input, sequence: -1 }).success).toBe(false);
  });

  it('rejects server positions outside the playfield and malformed snapshots', () => {
    expect(playerSchema.safeParse({ id: 'p1', x: 321, y: 90, distance: 0 }).success).toBe(false);
    expect(snapshotSchema.safeParse({ version: protocolVersion, roomId: 'harbor', players: [] }).success).toBe(false);
  });
});
